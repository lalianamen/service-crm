import "server-only";
import { notFound } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import { calculate, lineTotal } from "@/domain/money";
import type { JobStatus } from "@/lib/database.types";
import type { JobListQuery } from "@/schemas/job";
import { MANAGERS, requireCompany } from "./context";

export const JOB_PAGE = 25;

/** What the SQL function list_jobs returns. */
export type JobRow = {
  id: string;
  number: number;
  title: string;
  status: JobStatus;
  customer_id: string;
  customer: string;
  address: string;
  created_at: string;
  scheduled_start: string | null;
  completed_at: string | null;
  deleted_at: string | null;
  total_cents: number;
  assignees: string | null;
  total: number;
};

export async function listJobs(query: Partial<JobListQuery> & { customerId?: string }) {
  const { db, company } = await requireCompany(MANAGERS);
  const { rows } = await db((q) =>
    sql<JobRow>`select * from list_jobs(${company.id}, p_query => ${query.q ?? ""}, p_tab => ${query.tab ?? "all"},
      p_customer => ${query.customerId ?? null}, p_limit => ${JOB_PAGE}, p_offset => ${((query.page ?? 1) - 1) * JOB_PAGE})`.execute(q),
  );
  return { rows, total: rows[0]?.total ?? 0 };
}

export type MyJob = Pick<JobRow, "id" | "number" | "title" | "status" | "customer" | "address" | "scheduled_start" | "completed_at">;

/** Jobs given to the signed-in person. */
export async function listMyJobs() {
  const { db, company } = await requireCompany();
  return (await db((q) => sql<MyJob>`select * from my_jobs(${company.id})`.execute(q))).rows;
}

/**
 * One job for whoever may see it: the database gives a technician only their own jobs.
 * Costs and profit are asked for only on behalf of the owner and the office, and the database repeats that check.
 */
export async function getJob(id: string) {
  const { db, company } = await requireCompany();
  if (!z.uuid().safeParse(id).success) notFound();
  const manager = MANAGERS.includes(company.role);
  const found = await db(async (q) => {
    const job = await q.selectFrom("jobs").selectAll().where("company_id", "=", company.id).where("id", "=", id).executeTakeFirst();
    if (!job) return null;
    const customer = (await sql<{ name: string; phones: string[] }>`select * from job_customer(${id})`.execute(q)).rows[0];
    const lines = await q
      .selectFrom("line_items")
      .select(["id", "parent_id", "kind", "name", "description", "quantity", "unit", "price_cents", "taxable", "price_item_id"])
      .where("company_id", "=", company.id)
      .where("job_id", "=", id)
      .where("deleted_at", "is", null)
      .orderBy("position")
      .execute();
    const assignees = await q
      .selectFrom("job_assignees")
      .select(["user_id", "name"])
      .where("job_id", "=", id)
      .where("deleted_at", "is", null)
      .orderBy("name")
      .execute();
    const costs = manager
      ? await q.selectFrom("line_item_costs").select(["line_item_id", "cost_cents"]).where("company_id", "=", company.id).where("job_id", "=", id).execute()
      : [];
    const costOf = new Map(costs.map((c) => [c.line_item_id, c.cost_cents]));
    const items = lines
      .filter((l) => !l.parent_id)
      .map((l) => ({ ...l, cost_cents: costOf.get(l.id) ?? null, children: lines.filter((c) => c.parent_id === l.id) }));
    return { ...job, customer, assignees, items };
  });
  if (!found?.customer) notFound();
  const totals = calculate(found.items, { type: found.discount_type, value: found.discount_value }, found.tax_rate);
  const priced = found.items.filter((i) => i.cost_cents !== null);
  const cost = priced.reduce((sum, i) => sum + lineTotal({ quantity: i.quantity, price_cents: i.cost_cents!, taxable: false }), 0);
  return {
    ...found,
    totals,
    /** null for a technician, and while no cost is known */
    profit: manager && priced.length ? { cost, profit: totals.subtotal - totals.discount - cost, incomplete: priced.length < found.items.length } : null,
  };
}
export type Job = Awaited<ReturnType<typeof getJob>>;

/** People who can be given a job, and the tax rate a new job starts with. */
export async function getJobDefaults() {
  const { db, company } = await requireCompany(MANAGERS);
  return db(async (q) => {
    const people = await q
      .selectFrom("memberships")
      .select(["user_id as id", "display_name as name", "email"])
      .where("company_id", "=", company.id)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      .execute();
    const { default_tax_rate } = await q.selectFrom("companies").select("default_tax_rate").where("id", "=", company.id).executeTakeFirstOrThrow();
    return { people: people.map((p) => ({ id: p.id, name: p.name || p.email })), taxRate: default_tax_rate };
  });
}

/** The customer a new job starts with, when it is opened from their page. */
export async function getJobCustomer(id: string | undefined) {
  if (!z.uuid().safeParse(id).success) return null;
  const { db, company } = await requireCompany(MANAGERS);
  const customer = await db((q) =>
    q
      .selectFrom("customers")
      .select(["id", "display_name as name", "do_not_service"])
      .where("company_id", "=", company.id)
      .where("id", "=", id!)
      .where("deleted_at", "is", null)
      .executeTakeFirst(),
  );
  return customer ?? null;
}
