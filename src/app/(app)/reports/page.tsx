import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronDown, Download } from "lucide-react";
import { Field } from "@/components/field";
import { PageHeader, Panel } from "@/components/panel";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCents } from "@/domain/money";
import { moveDay, nextDay } from "@/domain/schedule";
import { MonthChart } from "@/features/reports/month-chart";
import { Table } from "@/features/reports/table";
import { reportQuery, type ReportName } from "@/schemas/schedule";
import { MANAGERS, requireCompany } from "@/server/context";
import { todayIn } from "@/server/invoices";
import { getReports, periodOf } from "@/server/reports";

export async function generateMetadata() {
  return { title: (await getTranslations("reports"))("title") };
}

const FEW = 15;

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const { company } = await requireCompany(MANAGERS);
  const period = await periodOf(reportQuery.parse(await searchParams));
  const [r, t, format] = await Promise.all([getReports(period), getTranslations("reports"), getFormatter()]);
  const today = todayIn(company.timezone);
  const month = `${today.slice(0, 7)}-01`;
  const lastMonth = moveDay("month", month, -1);
  const presets = { year: "", thisYear: `from=${today.slice(0, 4)}-01-01&to=${today}`, thisMonth: `from=${month}&to=${today}`, lastMonth: `from=${lastMonth}&to=${nextDay(month, -1)}` };
  const monthName = (m: string) => format.dateTime(new Date(`${m}-01T00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  const csv = (report: ReportName) => (
    <a href={`/reports/export?${new URLSearchParams({ ...period, report })}`} download aria-label={t("export", { name: t(report) })} className={buttonClass({ variant: "ghost", className: "min-h-11" })}><Download aria-hidden />CSV</a>
  );
  const empty = <p className="text-muted-foreground">{t("empty")}</p>;
  const oldest = Math.max(...r.ages.map((a) => a.sum), 1);
  return (
    <>
      <PageHeader title={t("title")} />
      <nav aria-label={t("title")} className="mb-3 flex flex-wrap gap-2">
        {(Object.keys(presets) as (keyof typeof presets)[]).map((key) => <Link key={key} href={`/reports?${presets[key]}`} className={buttonClass({ variant: "outline", className: "min-h-11" })}>{t(key)}</Link>)}
      </nav>
      <form key={period.from + period.to} className="mb-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-[11rem_11rem_auto] sm:justify-start">
        <Field id="from" label={t("from")}><Input id="from" name="from" type="date" defaultValue={period.from} /></Field>
        <Field id="to" label={t("to")}><Input id="to" name="to" type="date" defaultValue={period.to} /></Field>
        <Button type="submit" variant="secondary" className="col-span-2 sm:col-span-1">OK</Button>
      </form>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {(["billed", "received", "average", "debt"] as const).map((key) => (
            <div key={key} className="rounded-xl border bg-card p-4">
              <dt>{t(key)}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{formatCents(r[key])}</dd>
              <dd className="text-sm text-muted-foreground">{t(`${key}Hint`)}</dd>
            </div>
          ))}
        </dl>
        <Panel title={t("months")} action={csv("months")}>
          <MonthChart months={r.months} />
          <details className="group mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"><ChevronDown className="size-4 group-open:rotate-180" aria-hidden />{t("table")}</summary>
            <Table
              head={[t("month"), t("invoices"), t("billed"), t("received")]}
              rows={r.months.toReversed().map((m) => [monthName(m.month), m.invoices, formatCents(m.billed), formatCents(m.received)])}
              foot={[t("total"), r.months.reduce((sum, m) => sum + m.invoices, 0), formatCents(r.billed), formatCents(r.received)]}
            />
          </details>
        </Panel>
        <Panel title={t("debts")} action={csv("debts")}>
          {r.debt === 0 ? <p className="text-muted-foreground">{t("debtsEmpty")}</p> : (
            <>
              <Table
                head={[t("age"), t("count"), t("sum")]}
                rows={r.ages.map((a) => [
                  <span key="age" className="grid gap-1">{a.age}<span aria-hidden className="h-1.5 rounded-full bg-primary" style={{ width: `${(a.sum / oldest) * 100}%` }} /></span>, a.count, formatCents(a.sum),
                ])}
                foot={[t("total"), r.debts.length, formatCents(r.debt)]}
              />
              <Link href="/invoices?tab=open" className="mt-2 inline-flex min-h-11 items-center text-primary underline">{t("openInvoices")}</Link>
            </>
          )}
        </Panel>
        <Panel title={t("jobs")} action={csv("jobs")}>
          {!r.jobs.length ? empty : (
            <>
              <p className="mb-2 text-sm text-muted-foreground">{t("profitHint")}</p>
              {r.unknown > 0 && <p className="mb-2 rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground">{t("unknown", { count: r.unknown })}</p>}
              <Table
                head={[t("job"), t("sum"), t("cost"), t("profit")]}
                rows={r.jobs.slice(0, FEW).map((j) => [
                  <Link key="job" href={`/jobs/${j.id}`} className="inline-block min-h-11 underline-offset-2 hover:underline">№{j.number} {j.customer}<span className="block text-muted-foreground">{j.title}</span></Link>,
                  formatCents(j.sum), j.unknown ? <span key="cost">{formatCents(j.cost)}<span className="block text-muted-foreground">{t("noCost")}</span></span> : formatCents(j.cost), formatCents(j.profit),
                ])}
                foot={[t("total"), formatCents(r.sum), formatCents(r.cost), formatCents(r.profit)]}
              />
              {r.jobs.length > FEW && <p className="mt-2 text-sm text-muted-foreground">{t("first", { count: FEW })}</p>}
            </>
          )}
        </Panel>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
          <Panel title={t("sources")} action={csv("sources")}>
            {!r.sources.length ? empty : <Table head={[t("source"), t("customers"), t("jobsCount"), t("sum")]} rows={r.sources.slice(0, FEW).map((s) => [s.source || t("noSource"), s.customers, s.jobs, formatCents(s.sum)])} />}
          </Panel>
          <Panel title={t("services")} action={csv("services")}>
            {!r.services.length ? empty : <Table head={[t("service"), t("jobsCount"), t("sum")]} rows={r.services.slice(0, FEW).map((s) => [s.name, s.jobs, formatCents(s.sum)])} />}
          </Panel>
        </div>
      </div>
    </>
  );
}
