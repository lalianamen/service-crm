import { randomUUID } from "node:crypto";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { isNotFound, openKey, withKey } from "@/server/api";
import { operations, Refusal } from "@/server/operations";
import { errorCode } from "@/server/result";

/** The same operations as in /api/v1, as tools for an assistant. The key decides which of them it sees. */
async function handle(request: Request) {
  const key = await openKey(request);
  if (key instanceof Response) return key;
  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: "service-crm", version: "1.0.0" });
    for (const { name, method, about, input, run } of operations) {
      const readOnlyHint = method === "GET";
      if (!readOnlyHint && !key.can_write) continue;
      server.registerTool(name, { description: about, inputSchema: input, annotations: { readOnlyHint, destructiveHint: false, openWorldHint: false } }, async (given) => {
        try {
          return { content: [{ type: "text", text: JSON.stringify(await withKey(key, () => run(given, randomUUID()))) }] };
        } catch (error) {
          const reason = isNotFound(error) ? { error: "not_found" } : error instanceof Refusal ? { error: error.code, details: error.details } : { error: errorCode(error) };
          return { isError: true, content: [{ type: "text", text: JSON.stringify(reason) }] };
        }
      });
    }
    return server;
  });
  return handler.fetch(request);
}
export { handle as GET, handle as POST, handle as DELETE };
