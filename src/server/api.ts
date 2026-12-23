import "server-only";
import { createHash } from "node:crypto";
import { isHTTPAccessFallbackError } from "next/dist/client/components/http-access-fallback/http-access-fallback";
import { sql } from "kysely";
import { asUser } from "@/lib/db";
import { allowAttempt } from "./auth";
import { asProgram } from "./context";

type Key = { id: string; company_id: string; user_id: string; name: string; can_write: boolean };
export const PER_MINUTE = 120;

/** Checks the key and the pace. A refusal is a ready answer. */
export async function openKey(request: Request): Promise<Key | Response> {
  const token = request.headers.get("authorization")?.match(/^Bearer (crm_[\w-]{43})$/)?.[1];
  const key = token && (await asUser(null, async (q) =>
    (await sql<Key>`select * from open_api_key(${createHash("sha256").update(token).digest("hex")})`.execute(q)).rows[0]));
  if (!key) return Response.json({ error: "bad_key" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  if (!(await allowAttempt("api", key.id, PER_MINUTE, 1))) return Response.json({ error: "too_many_requests" }, { status: 429, headers: { "Retry-After": "60" } });
  return key;
}

/** Runs as the owner of the key, in its company only. The database refuses to write for a key that may only read. */
export const withKey = <T>(key: Key, work: () => Promise<T>) =>
  asProgram({ userId: key.user_id, companyId: key.company_id, program: { actor: "api", name: key.name, readOnly: !key.can_write } }, work);

export const isNotFound = (error: unknown) => isHTTPAccessFallbackError(error);
