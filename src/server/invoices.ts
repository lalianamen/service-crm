import "server-only";
import { notFound } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import { readShows } from "@/domain/blocks";
import type { Db } from "@/lib/db";
import { searchText } from "@/lib/phone";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import type { InvoiceListQuery, PayStatus, PaymentMethod, Snapshot } from "@/schemas/document";
import { MANAGERS, requireCompany } from "./context";
import { addressLine, getLogo, issuerOf, openLinks, optionOf, payerOf, revisionsOf } from "./documents";
import { getJob, type Job } from "./jobs";

export const INVOICE_PAGE = 25;
const DEFAULT_TERMS = 14;

export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const todayIn = (timezone: string) => toLocalInput(new Date(), timezone).slice(0, 10);

export type InvoiceRow = {
  id: string; number: number; issuer: string; status: "draft" | "sent" | "void"; invoice_date: string; due_date: string;
  job_id: string; job_number: number; title: string; customer_id: string; customer: string;
  total_cents: number; paid_cents: number; balance_cents: number; pay_status: PayStatus | "void";
  total: number; sum_cents: number; sum_balance_cents: number;
};

export async function findInvoices(query: Partial<InvoiceListQuery> & { customerId?: string }, limit = INVOICE_PAGE) {
  const { db, company } = await requireCompany(MANAGERS);
  const filter = JSON.stringify({ tab: query.tab, q: (query.q && searchText(query.q)) || undefined, from: query.from || undefined, to: query.to || undefined, customer: query.customerId });
  const { rows } = await db((q) => sql<InvoiceRow>`select * from list_invoices(${company.id}, ${filter}::jsonb, ${limit}, ${((query.page ?? 1) - 1) * INVOICE_PAGE})`.execute(q));
  return { rows, total: rows[0]?.total ?? 0, sum: rows[0]?.sum_cents ?? 0, balance: rows[0]?.sum_balance_cents ?? 0 };
}

/** The invoice in force for a job. A second press, or two people at once, get the same one. */
export async function ensureInvoice(q: Db, companyId: string, jobId: string, date: string) {
  const job = await q.selectFrom("jobs").select("customer_id").where("company_id", "=", companyId).where("id", "=", jobId).where("deleted_at", "is", null).forUpdate().executeTakeFirst();
  if (!job) return null;
  const existing = await q.selectFrom("invoices").select("id").where("job_id", "=", jobId).where("status", "<>", "void").executeTakeFirst();
  if (existing) return existing.id;
  // the invoice comes from the company that made the offer
  const offer = await q
    .selectFrom("jobs as j").innerJoin("estimate_options as o", "o.id", "j.estimate_option_id").innerJoin("estimates as e", "e.id", "o.estimate_id")
    .select("e.issuer_id").where("j.id", "=", jobId).executeTakeFirst();
  const { payment_terms_days: terms } = await q.selectFrom("customers").select("payment_terms_days").where("id", "=", job.customer_id).executeTakeFirstOrThrow();
  const { id } = await q
    .insertInto("invoices")
    .values({
      company_id: companyId, issuer_id: offer?.issuer_id ?? companyId, job_id: jobId, invoice_date: date, due_date: addDays(date, terms ?? DEFAULT_TERMS),
      number: sql<number>`private.next_number(${companyId}, 'invoice')`,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return id;
}

export type Payment = {
  id: string; kind: "payment" | "deposit" | "refund"; method: PaymentMethod; amount_cents: number; paid_on: string; check_number: string; note: string; refund_of: string | null;
  /** What can still be given back from this payment. */
  refundable: number;
};
async function paymentsOf(q: Db, jobId: string): Promise<Payment[]> {
  const rows = (await q
    .selectFrom("payments")
    .select(["id", "kind", "method", "amount_cents", "paid_on", "check_number", "note", "refund_of"])
    .where("job_id", "=", jobId)
    .where("deleted_at", "is", null)
    .orderBy("paid_on")
    .orderBy("created_at")
    .execute()) as Omit<Payment, "refundable">[];
  return rows.map((p) => ({ ...p, refundable: p.kind === "refund" ? 0 : p.amount_cents - rows.filter((r) => r.refund_of === p.id).reduce((sum, r) => sum + r.amount_cents, 0) }));
}

/** Money of one job, for the owner and the office. */
export async function getJobMoney(jobId: string) {
  const { db, company } = await requireCompany(MANAGERS);
  return db(async (q) => {
    const money = await q.selectFrom("job_money").selectAll().where("job_id", "=", jobId).where("company_id", "=", company.id).executeTakeFirst();
    if (!money) notFound();
    return {
      payments: await paymentsOf(q, jobId),
      status: money.pay_status as PayStatus,
      invoice: money.invoice_id ? { id: money.invoice_id, number: money.invoice_number!, status: money.invoice_status!, due_date: money.due_date! } : null,
      total: money.total_cents!, paid: money.paid_cents! - money.refunded_cents!, balance: money.balance_cents!, overpaid: money.overpaid_cents!,
    };
  });
}
export type JobMoney = Awaited<ReturnType<typeof getJobMoney>>;

async function snapshotOf(q: Db, companyId: string, invoice: { number: number; issuer_id: string; invoice_date: string; due_date: string; message: string }, job: Job, payments: Payment[]): Promise<Snapshot> {
  const customer = await payerOf(q, companyId, job.customer_id);
  const place = job.work_mode === "field" ? addressLine(job) : "";
  return {
    kind: "invoice", number: invoice.number, title: job.title, ...(await issuerOf(q, invoice.issuer_id)), customer, place,
    date: invoice.invoice_date, due_date: invoice.due_date, valid_until: null, message: [job.summary, invoice.message].filter(Boolean).join("\n\n"),
    options: [optionOf({ id: job.id, name: "", items: job.items, off: job.blocks_off, discount: { type: job.discount_type, value: job.discount_value }, taxRate: job.tax_rate }, readShows(job.block_show))],
    payments: payments.map(({ kind, method, amount_cents, paid_on }) => ({ kind, method, amount_cents, paid_on })),
  };
}

/** The invoice with its document the way it would go out now. */
export async function getInvoice(id: string) {
  const { db, company } = await requireCompany(MANAGERS);
  if (!z.uuid().safeParse(id).success) notFound();
  const invoice = await db((q) => q.selectFrom("invoices").selectAll().where("company_id", "=", company.id).where("id", "=", id).executeTakeFirst());
  if (!invoice) notFound();
  const job = await getJob(invoice.job_id);
  return db(async (q) => {
    const payments = await paymentsOf(q, job.id);
    const snapshot = await snapshotOf(q, company.id, invoice, job, payments);
    const last = await q.selectFrom("document_revisions").select("version").where("invoice_id", "=", id).orderBy("version", "desc").limit(1)
      .select(sql<boolean>`snapshot = ${JSON.stringify(snapshot)}::jsonb`.as("same")).executeTakeFirst();
    return {
      ...invoice, status: invoice.status as InvoiceRow["status"], job, snapshot, logo: await getLogo(q, snapshot.issuer.logo_id),
      revisions: await revisionsOf(q, "invoice", id), links: await openLinks(q, "invoice", id),
      /** Something changed after the last sending. */
      changed: last ? !last.same : false,
    };
  });
}

/** Lifetime money of a customer. */
export async function getCustomerMoney(customerId: string) {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) =>
    q
      .selectFrom("jobs as j")
      .innerJoin("job_money as m", "m.job_id", "j.id")
      .select([
        sql<number>`coalesce(sum(m.paid_cents - m.refunded_cents), 0)::bigint`.as("paid"),
        sql<number>`coalesce(sum(m.balance_cents) filter (where m.invoice_id is not null), 0)::bigint`.as("debt"),
      ])
      .where("j.company_id", "=", company.id)
      .where("j.customer_id", "=", customerId)
      .where("j.deleted_at", "is", null)
      .executeTakeFirstOrThrow(),
  );
}

/** Money of the home page: what came in this month, and what the jobs finished this month earned after purchases. */
export async function getMoneyStats() {
  const { db, company } = await requireCompany(MANAGERS);
  const first = `${todayIn(company.timezone).slice(0, 7)}-01`;
  const since = fromLocalInput(`${first}T00:00`, company.timezone);
  return db(async (q) => {
    const { received } = await q
      .selectFrom("payments as p")
      .innerJoin("jobs as j", "j.id", "p.job_id")
      .select(sql<number>`coalesce(sum(case when p.kind = 'refund' then -p.amount_cents else p.amount_cents end), 0)::bigint`.as("received"))
      .where("p.company_id", "=", company.id)
      .where("p.deleted_at", "is", null)
      .where("j.deleted_at", "is", null)
      .where("p.paid_on", ">=", first)
      .executeTakeFirstOrThrow();
    const { rows } = await sql<{ profit: number; unknown: number }>`
      select coalesce(sum(j.total_cents - j.tax_cents - c.cost), 0)::bigint as profit, count(*) filter (where c.missing) as unknown
      from jobs j cross join lateral (
        select coalesce(sum(round(l.quantity * k.cost_cents)), 0) as cost, coalesce(bool_or(k.cost_cents is null and l.kind in ('equipment', 'material')), false) as missing
        from line_items l left join line_item_costs k on k.line_item_id = l.id
        where l.job_id = j.id and l.parent_id is null and l.deleted_at is null and l.kind::text <> all (j.blocks_off)
      ) c
      where j.company_id = ${company.id} and j.deleted_at is null and j.status = 'completed' and j.completed_at >= ${since}`.execute(q);
    const won = await sql<{ count: number; sum: number }>`
      select count(*) as count, coalesce(sum(o.total_cents), 0)::bigint as sum from estimates e join estimate_options o on o.estimate_id = e.id and o.status = 'approved' and o.deleted_at is null
      where e.company_id = ${company.id} and e.deleted_at is null and e.outcome = 'won' and o.answered_at >= ${since}`.execute(q);
    return { won: won.rows[0], received, profit: rows[0].profit, unknown: rows[0].unknown };
  });
}
