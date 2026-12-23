import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isNotFound, openKey, withKey } from "@/server/api";
import { operations, Refusal } from "@/server/operations";
import { errorCode } from "@/server/result";

const answer = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** "jobs/{id}" against "jobs/5f…": what stands in place of {id}, or null when it is another address. */
function match(path: string, parts: string[]) {
  const pattern = path.split("/");
  if (pattern.length !== parts.length) return null;
  const values: Record<string, string> = {};
  return pattern.every((p, i) => (p.startsWith("{") ? (values[p.slice(1, -1)] = parts[i]) : p === parts[i])) ? values : null;
}

async function handle(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const key = await openKey(request);
  if (key instanceof Response) return key;
  const { path } = await params;
  const here = operations.flatMap((operation) => {
    const values = match(operation.path, path);
    return values ? [{ operation, values }] : [];
  });
  const found = here.find((h) => h.operation.method === request.method);
  if (!found) return answer(here.length ? 405 : 404, { error: here.length ? "method_not_allowed" : "not_found" });
  const { operation, values } = found;
  if (operation.method === "POST" && !key.can_write) return answer(403, { error: "read_only_key" });

  const given = operation.method === "GET" ? Object.fromEntries(new URL(request.url).searchParams) : await request.json().catch(() => null);
  const input = operation.input.strict().safeParse(given && typeof given === "object" ? { ...given, ...values } : given);
  if (!input.success) return answer(400, { error: "invalid", details: input.error.issues.map((i) => ({ field: i.path.join("."), problem: i.message })) });
  const repeat = z.uuid().safeParse(request.headers.get("idempotency-key"));
  try {
    return answer(operation.method === "GET" ? 200 : 201, (await withKey(key, () => operation.run(input.data, repeat.data ?? randomUUID()))) as object);
  } catch (error) {
    if (isNotFound(error)) return answer(404, { error: "not_found" });
    if (error instanceof Refusal) return answer(error.code === "duplicates" ? 409 : error.code === "unknown" ? 500 : 422, { error: error.code, details: error.details });
    return answer(500, { error: errorCode(error) });
  }
}
export { handle as GET, handle as POST };
