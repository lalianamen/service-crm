import "server-only";
import { notFound } from "next/navigation";
import { sql } from "kysely";
import type { CustomerType } from "@/lib/database.types";
import type { Db } from "@/lib/db";
import type { CustomerListQuery } from "@/schemas/customer";
import { MANAGERS, requireCompany } from "./context";

export const PAGE_SIZE = 25;

/** What the SQL function list_customers returns. */
export type CustomerRow = {
  id: string;
  display_name: string;
  company_name: string;
  type: CustomerType;
  source: string;
  do_not_service: boolean;
  needs_details: boolean;
  phone: string | null;
  email: string | null;
  address: string | null;
  created_at: string;
  deleted_at: string | null;
  total: number;
};
export type CustomerDebt = CustomerRow & { debt: number };

async function sourcesOf(q: Db, companyId: string) {
  const { rows } = await sql<{ source: string }>`select source from customer_sources(${companyId}) as source`.execute(q);
  return rows.map((r) => r.source);
}

export async function listCustomers(query: CustomerListQuery) {
  const { db, company } = await requireCompany(MANAGERS);
  return db(async (q) => {
    const { rows } = await sql<CustomerRow>`select * from list_customers(${company.id}, p_query => ${query.q},
      p_filter => ${query.filter}, p_type => ${query.type ?? null}, p_source => ${query.source || null},
      p_sort => ${query.sort}, p_limit => ${PAGE_SIZE}, p_offset => ${(query.page - 1) * PAGE_SIZE})`.execute(q);
    const debts = rows.length
      ? await q.selectFrom("jobs as j").innerJoin("job_money as m", "m.job_id", "j.id")
          .select(["j.customer_id as id", sql<number>`sum(m.balance_cents)::bigint`.as("debt")])
          .where("j.company_id", "=", company.id).where("j.customer_id", "in", rows.map((r) => r.id)).where("j.deleted_at", "is", null).where("m.invoice_id", "is not", null)
          .groupBy("j.customer_id").execute()
      : [];
    const debtOf = new Map(debts.map((d) => [d.id, d.debt]));
    return { rows: rows.map((r): CustomerDebt => ({ ...r, debt: debtOf.get(r.id) ?? 0 })), total: rows[0]?.total ?? 0, sources: await sourcesOf(q, company.id) };
  });
}

export async function getSources() {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) => sourcesOf(q, company.id));
}

export async function getCustomer(id: string) {
  const { db, company } = await requireCompany(MANAGERS);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const found = await db(async (q) => {
    const customer = await q
      .selectFrom("customers")
      .selectAll()
      .where("company_id", "=", company.id)
      .where("id", "=", id)
      .executeTakeFirst();
    if (!customer) return null;
    const customer_contacts = await q
      .selectFrom("customer_contacts")
      .selectAll()
      .where("company_id", "=", company.id)
      .where("customer_id", "=", id)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      .execute();
    const addresses = await q
      .selectFrom("addresses")
      .selectAll()
      .where("company_id", "=", company.id)
      .where("customer_id", "=", id)
      .where("deleted_at", "is", null)
      .orderBy("is_office", "desc")
      .orderBy("created_at")
      .execute();
    const billsTo = customer.bills_to_customer_id
      ? await q
          .selectFrom("customers")
          .select(["id", "display_name"])
          .where("company_id", "=", company.id)
          .where("id", "=", customer.bills_to_customer_id)
          .executeTakeFirst()
      : undefined;
    const assets = await q
      .selectFrom("customer_assets")
      .select(["id", "name", "model", "serial", "year", "plate", "note"])
      .where("company_id", "=", company.id)
      .where("customer_id", "=", id)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      .execute();
    return { ...customer, customer_contacts, addresses, assets, billsTo: billsTo ?? null };
  });
  if (!found) notFound();
  return found;
}
export type Customer = Awaited<ReturnType<typeof getCustomer>>;

export async function getHistory(entity?: { type: string; id: string }, limit = 50) {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) =>
    q
      .selectFrom("activity_events")
      .selectAll()
      .where("company_id", "=", company.id)
      .$if(Boolean(entity), (e) => e.where("entity_type", "=", entity!.type).where("entity_id", "=", entity!.id))
      .orderBy("id", "desc")
      .limit(limit)
      .execute(),
  );
}
export type HistoryEvent = Awaited<ReturnType<typeof getHistory>>[number];

/** Who a document is for: the name with everything needed to call or write. For the owner and the office. */
export async function getContacts(id: string) {
  const { db, company } = await requireCompany(MANAGERS);
  const rows = await db((q) => q.selectFrom("customer_contacts").select(["type", "value"]).where("company_id", "=", company.id).where("customer_id", "=", id)
    .where("deleted_at", "is", null).orderBy("is_primary", "desc").orderBy("created_at").execute());
  return { phones: rows.filter((c) => c.type === "phone").map((c) => c.value), email: rows.find((c) => c.type === "email")?.value ?? "" };
}
