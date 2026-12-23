import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Panel } from "@/components/panel";
import { buttonClass } from "@/components/ui/button";
import { JobList } from "@/features/jobs/job-list";
import { formatCents } from "@/domain/money";
import { Agenda } from "@/features/schedule/agenda";
import { HistoryList } from "@/features/customers/history-list";
import { customerListSchema } from "@/schemas/customer";
import { requireCompany } from "@/server/context";
import { getExpiring } from "@/server/credentials";
import { getHistory, listCustomers } from "@/server/customers";
import { findEstimates } from "@/server/estimates";
import { findInvoices, getMoneyStats, todayIn } from "@/server/invoices";
import { getJobStats, listJobs, listMyJobs } from "@/server/jobs";
import { listLeads } from "@/server/leads";
import { getVisits } from "@/server/schedule";
import { getSignInMethods } from "@/server/sign-in-methods";

export default async function HomePage() {
  const { company, user } = await requireCompany();
  const t = await getTranslations();
  const title = user.name ? t("home.title", { name: user.name }) : t("home.titleNoName");
  if (company.role === "technician") {
    const jobs = await listMyJobs();
    return (
      <>
        <PageHeader title={title} />
        {jobs.length ? (
          <JobList jobs={jobs} timezone={company.timezone} />
        ) : (
          <EmptyState title={t("home.technicianEmpty")} hint={t("home.technicianHint")} />
        )}
      </>
    );
  }

  const format = await getFormatter();
  const today = todayIn(company.timezone);
  const [methods, all, needsDetails, stats, money, invoices, overdue, estimates, jobs, events, visits, leads, expiring] = await Promise.all([
    getSignInMethods(),
    listCustomers(customerListSchema.parse({})),
    listCustomers(customerListSchema.parse({ filter: "needs_details" })),
    getJobStats(),
    getMoneyStats(),
    findInvoices({ tab: "open" }, 1),
    findInvoices({ tab: "overdue" }, 1),
    findEstimates({ tab: "open" }, 1),
    listJobs({}),
    getHistory(undefined, 30),
    getVisits(today, today),
    listLeads({ tab: "open" }),
    getExpiring(),
  ]);
  const card = "grid content-start gap-1 rounded-xl border bg-card p-4 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50";
  return (
    <>
      <PageHeader title={title} />
      <div className="grid gap-4">
        {!user.twoFactor && methods.password && (
          <Link href="/settings/security" className={card}>
            <span className="font-semibold">{t("home.protect")}</span>
            <span className="text-sm text-muted-foreground">{t("home.protectHint")}</span>
          </Link>
        )}
        {leads.total > 0 && (
          <Link href="/leads" className={card}>
            <span className="text-3xl font-semibold tabular-nums">{leads.total}</span>
            <span>{t("home.leads")}</span>
            <span className="line-clamp-1 text-sm text-muted-foreground">{leads.rows[0].name || leads.rows[0].phone || leads.rows[0].email}{leads.rows[0].note && `: ${leads.rows[0].note}`}</span>
          </Link>
        )}
        {expiring.length > 0 && (
          <Link href="/settings/licenses" className={card}>
            <span className="font-semibold">{t("home.expiring")}</span>
            {expiring.map((c) => (
              <span key={c.id} className={`text-sm break-words ${c.ended ? "text-destructive" : "text-muted-foreground"}`}>
                {c.name || t(`credentials.kinds.${c.kind}`)}, {c.owner}: {t(c.ended ? "credentials.ended" : "credentials.until", { date: format.dateTime(new Date(`${c.expires_on}T00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) })}
              </span>
            ))}
          </Link>
        )}
        {all.total === 0 ? (
          <EmptyState
            title={t("home.firstCustomer")}
            hint={t("home.firstCustomerHint")}
            action={<Link href="/customers/new" className={buttonClass({ size: "lg" })}>{t("customers.new")}</Link>}
          />
        ) : (
          <div className="grid gap-4">
            <section aria-label={t("home.today")} className="grid gap-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{t("home.today")}</h2>
                <Link href="/schedule" className={buttonClass({ variant: "ghost" })}>{t("nav.schedule")}</Link>
              </div>
              {visits.length ? <Agenda visits={visits} /> : <p className="text-muted-foreground">{t("home.todayEmpty")}</p>}
            </section>
            <section aria-label={t("jobs.title")} className="grid gap-3">
              <h2 className="text-lg font-semibold">{t("jobs.title")}</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {([["open", stats.open, "tab=open"], ["unscheduled", stats.unscheduled, "tab=unscheduled"], ["active", stats.active, "tab=active"], ["done", stats.done, `tab=completed&from=${stats.first}`]] as const).map(([key, count, query]) => (
                  <Link key={key} href={`/jobs?${query}`} className={card}>
                    <span className="text-3xl font-semibold tabular-nums">{count}</span>
                    <span>{t(`home.${key}`)}</span>
                    {key === "done" && <span className="text-sm text-muted-foreground tabular-nums">{t("home.doneSum", { sum: formatCents(stats.done_cents) })}</span>}
                  </Link>
                ))}
              </div>
            </section>
            <section aria-label={t("nav.invoices")} className="grid gap-3">
              <h2 className="text-lg font-semibold">{t("nav.invoices")}</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <Link href="/invoices?tab=open" className={card}>
                  <span className="text-2xl font-semibold tabular-nums">{formatCents(invoices.balance)}</span>
                  <span>{t("home.owed")}</span>
                  <span className="text-sm text-muted-foreground">{t("home.invoiceCount", { count: invoices.total })}</span>
                  {overdue.total > 0 && <span className="text-sm text-destructive">{t("home.overdueCount", { count: overdue.total })}</span>}
                </Link>
                <Link href="/invoices?tab=closed" className={card}>
                  <span className="text-2xl font-semibold tabular-nums">{formatCents(money.received)}</span>
                  <span>{t("home.received")}</span>
                </Link>
                <Link href={`/jobs?tab=completed&from=${stats.first}`} className={`${card} col-span-2 md:col-span-1`}>
                  <span className="text-2xl font-semibold tabular-nums">{formatCents(money.profit)}</span>
                  <span>{t("home.profit")}</span>
                  <span className="text-sm text-muted-foreground">{t("home.profitHint")}</span>
                  {money.unknown > 0 && <span className="text-sm text-muted-foreground">{t("home.profitUnknown", { count: money.unknown })}</span>}
                </Link>
              </div>
            </section>
            <section aria-label={t("nav.estimates")} className="grid gap-3">
              <h2 className="text-lg font-semibold">{t("nav.estimates")}</h2>
              <div className="grid grid-cols-2 gap-3">
                {([["estimatesOpen", "open", estimates.total, estimates.sum], ["estimatesWon", "won", money.won.count, money.won.sum]] as const).map(([key, tab, count, sum]) => (
                  <Link key={key} href={`/estimates?tab=${tab}`} className={card}>
                    <span className="text-3xl font-semibold tabular-nums">{count}</span>
                    <span>{t(`home.${key}`)}</span>
                    <span className="text-sm text-muted-foreground tabular-nums">{t("home.sum", { sum: formatCents(sum) })}</span>
                  </Link>
                ))}
              </div>
            </section>
            <h2 className="text-lg font-semibold">{t("nav.customers")}</h2>
            <div className="-mt-1 grid grid-cols-2 gap-3">
            <Link href="/customers" className={card}>
              <span className="text-3xl font-semibold tabular-nums">{all.total}</span>
              <span>{t("home.customersTotal")}</span>
            </Link>
            <Link href="/customers?filter=needs_details" className={card}>
              <span className="text-3xl font-semibold tabular-nums">{needsDetails.total}</span>
              <span>{t("home.needsDetails")}</span>
              <span className="text-sm text-muted-foreground">{t("home.needsDetailsHint")}</span>
            </Link>
            </div>
          </div>
        )}
        {jobs.rows.length > 0 && (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">{t("home.recentJobs")}</h2>
            <JobList jobs={jobs.rows.slice(0, 5)} timezone={company.timezone} />
          </section>
        )}
        <Panel title={t("home.recent")}>
          <HistoryList events={events} timezone={company.timezone} showSubject />
        </Panel>
      </div>
    </>
  );
}
