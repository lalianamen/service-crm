import "server-only";
import { notFound } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import { searchText } from "@/lib/phone";
import type { LeadListQuery } from "@/schemas/lead";
import { MANAGERS, requireCompany } from "./context";

export const LEAD_PAGE = 25;

export async function listLeads(query: Partial<LeadListQuery>) {
  const { db, company } = await requireCompany(MANAGERS);
  const words = searchText(query.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).map((w) => `%${w.replace(/[\\%_]/g, "\\$&")}%`);
  const rows = await db((q) => {
    let found = q
      .selectFrom("leads")
      .select(["id", "name", "phone", "email", "address", "note", "source", "status", "customer_id", "job_id", "estimate_id", "created_at"])
      .select(sql<number>`count(*) over ()`.as("total"))
      .where("company_id", "=", company.id)
      .where("deleted_at", "is", null);
    if (query.tab && query.tab !== "all") found = found.where("status", "=", query.tab);
    // digits of the phone as well as the way it was typed
    for (const word of words) found = found.where(sql<boolean>`lower(concat_ws(' ', name, phone, regexp_replace(phone, '\\D', '', 'g'), email, address, note, source)) like ${word}`);
    return found.orderBy("created_at", "desc").orderBy("id").limit(LEAD_PAGE).offset(((query.page ?? 1) - 1) * LEAD_PAGE).execute();
  });
  return { rows, total: rows[0]?.total ?? 0 };
}
export type LeadRow = Awaited<ReturnType<typeof listLeads>>["rows"][number];

export async function getLead(id: unknown) {
  const { db, company } = await requireCompany(MANAGERS);
  if (!z.uuid().safeParse(id).success) notFound();
  const lead = await db((q) =>
    q
      .selectFrom("leads as l")
      .leftJoin("customers as c", "c.id", "l.customer_id")
      .leftJoin("jobs as j", "j.id", "l.job_id")
      .leftJoin("estimates as e", "e.id", "l.estimate_id")
      .selectAll("l")
      .select(["c.display_name as customer", "c.do_not_service", "j.number as job_number", "e.number as estimate_number"])
      .where("l.company_id", "=", company.id)
      .where("l.id", "=", id as string)
      .where("l.deleted_at", "is", null)
      .executeTakeFirst(),
  );
  return lead ?? notFound();
}
export type Lead = Awaited<ReturnType<typeof getLead>>;
