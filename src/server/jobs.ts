import "server-only";
import { notFound } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import { active, isBought } from "@/domain/blocks";
import { calculate, lineTotal, parseCents } from "@/domain/money";
import type { JobStatus } from "@/lib/database.types";
import { searchText } from "@/lib/phone";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import type { PayStatus } from "@/schemas/document";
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
  callback: boolean;
  source: string;
  job_type: string;
  tags: string[];
  total: number;
  /** Of everything found, not only of this page. */
  sum_cents: number;
  pay_status: PayStatus;
  balance_cents: number;
};

type Filter = Partial<JobListQuery> & { customerId?: string; callbackOf?: string };

async function findJobs(query: Filter, limit: number, offset: number) {
  const { db, company } = await requireCompany(MANAGERS);
  const midnight = (day: string) => fromLocalInput(`${day}T00:00`, company.timezone);
  const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const filter = JSON.stringify({
    q: query.q && searchText(query.q),
    tab: query.tab,
    customer: query.customerId,
    callback_of: query.callbackOf,
    from: query.from ? midnight(query.from) : undefined,
    to: query.to ? midnight(nextDay(query.to)) : undefined,
    person: query.person || undefined,
    min: (query.min && parseCents(query.min)) ?? undefined,
    max: (query.max && parseCents(query.max)) ?? undefined,
    source: query.source || undefined,
    type: query.type || undefined,
    tag: query.tag || undefined,
    callback: query.callback === "1",
    pay: query.pay,
    sort: query.sort,
  }, (_, value) => (value === "" ? undefined : value));
  const { rows } = await db((q) => sql<JobRow>`select * from list_jobs(${company.id}, ${filter}::jsonb, ${limit}, ${offset})`.execute(q));
  return { rows, total: rows[0]?.total ?? 0, sum: rows[0]?.sum_cents ?? 0 };
}
export const listJobs = async (query: Filter) => findJobs(query, JOB_PAGE, ((query.page ?? 1) - 1) * JOB_PAGE);
export const EXPORT_LIMIT = 10_000;
export const exportJobs = async (query: Filter) => (await findJobs(query, EXPORT_LIMIT, 0)).rows;

export type JobWords = { sources: string[]; types: string[]; tags: string[]; suppliers: string[] };
/** Sources, types and tags used before. */
export async function getJobWords() {
  const { db, company } = await requireCompany(MANAGERS);
  return db(async (q) => {
    const words = (await sql<Omit<JobWords, "suppliers">>`select * from job_words(${company.id})`.execute(q)).rows[0];
    const suppliers = await q.selectFrom("suppliers").select("name").where("company_id", "=", company.id).where("deleted_at", "is", null).orderBy("name").execute();
    return { ...words, suppliers: suppliers.map((s) => s.name) };
  });
}

/** Numbers of the home page. A month starts at the company's midnight. */
export async function getJobStats() {
  const { db, company } = await requireCompany(MANAGERS);
  const first = `${toLocalInput(new Date(), company.timezone).slice(0, 7)}-01`;
  const since = fromLocalInput(`${first}T00:00`, company.timezone);
  const row = await db((q) =>
    q
      .selectFrom("jobs")
      .select((e) => [
        e.fn.countAll<number>().filterWhere("status", "not in", ["completed", "canceled"]).as("open"),
        e.fn.countAll<number>().filterWhere("status", "=", "unscheduled").as("unscheduled"),
        e.fn.countAll<number>().filterWhere("status", "in", ["on_my_way", "in_progress"]).as("active"),
        e.fn.countAll<number>().filterWhere((f) => f.and([f("status", "=", "completed"), f("completed_at", ">=", since)])).as("done"),
        sql<number>`coalesce(sum(total_cents) filter (where status = 'completed' and completed_at >= ${since}), 0)::bigint`.as("done_cents"),
      ])
      .where("company_id", "=", company.id)
      .where("deleted_at", "is", null)
      .executeTakeFirstOrThrow(),
  );
  return { ...row, first };
}

export async function getSavedViews() {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) => q.selectFrom("saved_views").select(["id", "name", "query"]).where("company_id", "=", company.id).orderBy("created_at").execute());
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
      .select(["id", "parent_id", "kind", "name", "description", "quantity", "unit", "price_cents", "taxable", "price_item_id", "supplier", "picked_at"])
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
    const asset = job.asset_id
      ? await q.selectFrom("customer_assets").select(["id", "name", "model", "serial", "year", "plate"]).where("id", "=", job.asset_id).executeTakeFirst()
      : undefined;
    const estimate = manager && job.estimate_option_id
      ? await q.selectFrom("estimate_options as o").innerJoin("estimates as e", "e.id", "o.estimate_id").select(["e.id", "e.number"]).where("o.id", "=", job.estimate_option_id).executeTakeFirst()
      : undefined;
    const callbackOf = job.callback_of
      ? await q.selectFrom("jobs").select(["id", "number"]).where("id", "=", job.callback_of).executeTakeFirst()
      : undefined;
    return { ...job, customer, assignees, items, asset: asset ?? null, callbackOf: callbackOf ?? null, estimate: estimate ?? null };
  });
  if (!found?.customer) notFound();
  const counted = active(found.items, found.blocks_off);
  const totals = calculate(counted, { type: found.discount_type, value: found.discount_value }, found.tax_rate);
  const priced = counted.filter((i) => i.cost_cents !== null);
  const cost = priced.reduce((sum, i) => sum + lineTotal({ quantity: i.quantity, price_cents: i.cost_cents!, taxable: false }), 0);
  return {
    ...found,
    totals,
    /** null for a technician, and while no cost is known */
    profit: manager && priced.length ? { cost, profit: totals.subtotal - totals.discount - cost, incomplete: counted.some((i) => i.cost_cents === null && (i.kind === "service" || isBought(i.kind))) } : null,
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
