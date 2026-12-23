import "server-only";
import { sql } from "kysely";
import { nextDay } from "@/domain/schedule";
import { fromLocalInput } from "@/lib/time";
import { MANAGERS, requireCompany } from "./context";
import { todayIn } from "./invoices";

export type Period = { from: string; to: string };

/** The last twelve months, unless a period was asked for. */
export async function periodOf(query: Period): Promise<Period> {
  const { company } = await requireCompany(MANAGERS);
  const today = todayIn(company.timezone);
  const to = query.to || today;
  const [year, month] = to.split("-").map(Number);
  const from = query.from || new Date(Date.UTC(year, month - 12, 1)).toISOString().slice(0, 10);
  return from <= to ? { from, to } : { from: to, to: from };
}

export type JobProfit = { id: string; number: number; title: string; customer: string; completed_at: string; sum: number; cost: number; profit: number; unknown: boolean };
const DEBT_AGES = ["0-30", "31-60", "61-90", "90+"] as const;
export type DebtAge = (typeof DEBT_AGES)[number];

/** Every sum comes from the same rows the lists of invoices, payments and jobs show. */
export async function getReports({ from, to }: Period) {
  const { db, company } = await requireCompany(MANAGERS);
  const since = fromLocalInput(`${from}T00:00`, company.timezone);
  const until = fromLocalInput(`${nextDay(to)}T00:00`, company.timezone);
  const done = sql`j.company_id = ${company.id} and j.deleted_at is null and j.status = 'completed' and j.completed_at >= ${since} and j.completed_at < ${until}`;
  return db(async (q) => {
    const months = (await sql<{ month: string; billed: number; received: number; invoices: number }>`
      with billed as (
        select date_trunc('month', i.invoice_date)::date as month, sum(j.total_cents) as sum, count(*) as invoices
        from invoices i join jobs j on j.id = i.job_id and j.deleted_at is null
        where i.company_id = ${company.id} and i.status <> 'void' and i.invoice_date between ${from} and ${to} group by 1
      ), received as (
        select date_trunc('month', p.paid_on)::date as month, sum(case when p.kind = 'refund' then -p.amount_cents else p.amount_cents end) as sum
        from payments p join jobs j on j.id = p.job_id and j.deleted_at is null
        where p.company_id = ${company.id} and p.deleted_at is null and p.paid_on between ${from} and ${to} group by 1
      )
      select to_char(m, 'YYYY-MM') as month, coalesce(b.sum, 0)::bigint as billed, coalesce(r.sum, 0)::bigint as received, coalesce(b.invoices, 0) as invoices
      from generate_series(date_trunc('month', ${from}::date), ${to}::date, interval '1 month') m
      left join billed b on b.month = m::date left join received r on r.month = m::date order by m`.execute(q)).rows;

    const today = todayIn(company.timezone);
    const debts = (await sql<{ id: string; number: number; customer: string; title: string; invoice_date: string; due_date: string; days: number; balance: number }>`
      select i.id, i.number, c.display_name as customer, j.title, i.invoice_date, i.due_date, greatest(${today}::date - i.invoice_date, 0) as days, m.balance_cents as balance
      from invoices i join jobs j on j.id = i.job_id and j.deleted_at is null join customers c on c.id = j.customer_id join job_money m on m.job_id = j.id
      where i.company_id = ${company.id} and i.status <> 'void' and m.balance_cents > 0 order by i.invoice_date, i.number`.execute(q)).rows;
    const ageOf = (days: number): DebtAge => (days <= 30 ? "0-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+");
    const ages = DEBT_AGES.map((age) => {
      const own = debts.filter((d) => ageOf(d.days) === age);
      return { age, count: own.length, sum: own.reduce((sum, d) => sum + d.balance, 0) };
    });

    const jobs = (await sql<JobProfit>`
      select j.id, j.number, j.title, c.display_name as customer, j.completed_at, (j.total_cents - j.tax_cents) as sum, k.cost,
        (j.total_cents - j.tax_cents - k.cost) as profit, k.missing as unknown
      from jobs j join customers c on c.id = j.customer_id cross join lateral (
        select coalesce(sum(round(l.quantity * x.cost_cents)), 0)::bigint as cost, coalesce(bool_or(x.cost_cents is null and l.kind in ('equipment', 'material')), false) as missing
        from line_items l left join line_item_costs x on x.line_item_id = l.id
        where l.job_id = j.id and l.parent_id is null and l.deleted_at is null and l.kind::text <> all (j.blocks_off)
      ) k where ${done} order by j.completed_at desc, j.number desc`.execute(q)).rows;

    const sources = (await sql<{ source: string; jobs: number; customers: number; sum: number }>`
      select coalesce(nullif(j.source, ''), c.source) as source, count(*) as jobs, count(distinct c.id) as customers, sum(j.total_cents)::bigint as sum
      from jobs j join customers c on c.id = j.customer_id where ${done} group by 1 order by 4 desc, 1`.execute(q)).rows;

    const services = (await sql<{ name: string; jobs: number; sum: number }>`
      select min(l.name) as name, count(distinct j.id) as jobs, sum(round(l.quantity * l.price_cents))::bigint as sum
      from line_items l join jobs j on j.id = l.job_id
      where ${done} and l.kind = 'service' and l.parent_id is null and l.deleted_at is null and l.kind::text <> all (j.blocks_off) group by lower(l.name) order by 3 desc, 1 limit 1000`.execute(q)).rows;

    const total = (key: "billed" | "received") => months.reduce((sum, m) => sum + m[key], 0);
    const add = (key: "sum" | "cost" | "profit") => jobs.reduce((sum, j) => sum + j[key], 0);
    const priced = sources.reduce((sum, s) => sum + s.sum, 0);
    const paidJobs = (await sql<{ count: number }>`select count(*) as count from jobs j where ${done} and j.total_cents > 0`.execute(q)).rows[0].count;
    return {
      months, billed: total("billed"), received: total("received"),
      debts, ages, debt: debts.reduce((sum, d) => sum + d.balance, 0),
      jobs, sum: add("sum"), cost: add("cost"), profit: add("profit"), unknown: jobs.filter((j) => j.unknown).length,
      sources, services,
      /** A free visit, such as a return under warranty, does not lower the average. */
      average: paidJobs ? Math.round(priced / paidJobs) : 0,
    };
  });
}
export type Reports = Awaited<ReturnType<typeof getReports>>;
