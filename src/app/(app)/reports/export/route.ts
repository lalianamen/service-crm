import { getTranslations } from "next-intl/server";
import { csvResponse } from "@/lib/csv";
import { toLocalInput } from "@/lib/time";
import { reportNames, reportQuery, type ReportName } from "@/schemas/schedule";
import { MANAGERS, requireCompany } from "@/server/context";
import { getReports, periodOf } from "@/server/reports";

/** The same numbers as on the page, all rows of them. */
export async function GET(request: Request) {
  const { company } = await requireCompany(MANAGERS);
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const name = reportNames.find((r) => r === query.report);
  if (!name) return new Response(null, { status: 404 });
  const period = await periodOf(reportQuery.parse(query));
  const [r, t] = await Promise.all([getReports(period), getTranslations("reports")]);
  const money = (cents: number) => cents / 100;
  const tables: Record<ReportName, () => (string | number)[][]> = {
    months: () => [[t("month"), t("invoices"), t("billed"), t("received")], ...r.months.map((m) => [m.month, m.invoices, money(m.billed), money(m.received)])],
    debts: () => [[t("number"), t("customer"), t("job"), t("date"), t("due"), t("days"), t("balance")], ...r.debts.map((d) => [d.number, d.customer, d.title, d.invoice_date, d.due_date, d.days, money(d.balance)])],
    jobs: () => [[t("number"), t("customer"), t("job"), t("finished"), t("sum"), t("cost"), t("profit")], ...r.jobs.map((j) => [j.number, j.customer, j.title, toLocalInput(j.completed_at, company.timezone).slice(0, 10), money(j.sum), money(j.cost), money(j.profit)])],
    sources: () => [[t("source"), t("customers"), t("jobsCount"), t("sum")], ...r.sources.map((s) => [s.source, s.customers, s.jobs, money(s.sum)])],
    services: () => [[t("service"), t("jobsCount"), t("sum")], ...r.services.map((s) => [s.name, s.jobs, money(s.sum)])],
  };
  return csvResponse(`${name}-${period.from}-${period.to}`, tables[name]());
}
