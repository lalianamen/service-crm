import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Panel } from "@/components/panel";
import { buttonClass } from "@/components/ui/button";
import { JobList } from "@/features/jobs/job-list";
import { HistoryList } from "@/features/customers/history-list";
import { cn } from "@/lib/utils";
import { customerListSchema } from "@/schemas/customer";
import { requireCompany } from "@/server/context";
import { getHistory, listCustomers } from "@/server/customers";
import { listJobs, listMyJobs } from "@/server/jobs";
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

  const [methods, all, needsDetails, unscheduled, jobs, events] = await Promise.all([
    getSignInMethods(),
    listCustomers(customerListSchema.parse({})),
    listCustomers(customerListSchema.parse({ filter: "needs_details" })),
    listJobs({ tab: "unscheduled" }),
    listJobs({}),
    getHistory(undefined, 30),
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
        {all.total === 0 ? (
          <EmptyState
            title={t("home.firstCustomer")}
            hint={t("home.firstCustomerHint")}
            action={<Link href="/customers/new" className={buttonClass({ size: "lg" })}>{t("customers.new")}</Link>}
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            <Link href="/jobs?tab=unscheduled" className={cn(card, "col-span-2 md:col-span-1")}>
              <span className="text-3xl font-semibold tabular-nums">{unscheduled.total}</span>
              <span>{t("home.unscheduled")}</span>
            </Link>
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
