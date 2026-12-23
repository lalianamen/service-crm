import "server-only";
import { sql } from "kysely";
import { callTurns } from "@/schemas/call";
import { MANAGERS, requireCompany } from "./context";

export const CALL_PAGE = 25;

export async function listCalls(page: number) {
  const { db, company } = await requireCompany(MANAGERS);
  const rows = await db((q) =>
    q
      .selectFrom("calls as x")
      .leftJoin("customers as c", "c.id", "x.customer_id")
      .leftJoin("leads as l", "l.id", "x.lead_id")
      .select(["x.id", "x.caller", "x.outcome", "x.seconds", "x.turns", "x.created_at", "x.lead_id", "x.customer_id", "c.display_name as customer", "l.name as lead"])
      .select(sql<number>`count(*) over ()`.as("total"))
      .where("x.company_id", "=", company.id)
      .orderBy("x.created_at", "desc")
      .limit(CALL_PAGE)
      .offset((page - 1) * CALL_PAGE)
      .execute(),
  );
  return { rows: rows.map((r) => ({ ...r, turns: callTurns.parse(r.turns).filter((x) => x.text) })), total: rows[0]?.total ?? 0 };
}

export async function getLines() {
  const { db, company } = await requireCompany(["owner"]);
  return db((q) =>
    q.selectFrom("phone_lines").select(["id", "number", "mode", "forward_to", "language", "about"])
      .where("company_id", "=", company.id).where("deleted_at", "is", null).orderBy("created_at").execute(),
  );
}
export type PhoneLine = Awaited<ReturnType<typeof getLines>>[number];
