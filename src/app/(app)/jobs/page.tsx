import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader } from "@/components/panel";
import { LinkTabs } from "@/components/tabs";
import { buttonClass } from "@/components/ui/button";
import { formatCents } from "@/domain/money";
import { JobFilters } from "@/features/jobs/job-filters";
import { JobList } from "@/features/jobs/job-list";
import { jobListSchema, jobQueryString, jobTabs } from "@/schemas/job";
import { requireCompany } from "@/server/context";
import { getJobDefaults, getJobWords, getSavedViews, JOB_PAGE, listJobs, listMyJobs } from "@/server/jobs";

export async function generateMetadata() {
  return { title: (await getTranslations("jobs"))("title") };
}

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const { company } = await requireCompany();
  const t = await getTranslations();
  if (company.role === "technician") {
    const jobs = await listMyJobs();
    return (
      <>
        <PageHeader title={t("home.myJobs")} />
        {jobs.length ? <JobList jobs={jobs} timezone={company.timezone} /> : <EmptyState title={t("home.technicianEmpty")} hint={t("home.technicianHint")} />}
      </>
    );
  }
  const query = jobListSchema.parse(await searchParams);
  const [{ rows, total, sum }, words, { people }, views] = await Promise.all([listJobs(query), getJobWords(), getJobDefaults(), getSavedViews()]);
  const filters = jobQueryString(query);
  return (
    <>
      <PageHeader
        title={t("jobs.title")}
        action={<span className="text-muted-foreground tabular-nums">{t("jobs.found", { count: total })}{sum > 0 && `, ${formatCents(sum)}`}</span>}
      />
      <LinkTabs
        label={t("jobs.title")}
        tabs={jobTabs.map((tab) => ({ href: `/jobs?${jobQueryString({ ...query, tab })}`, name: t(`jobs.tabs.${tab}`), active: tab === query.tab }))}
      />
      <JobFilters query={query} words={words} people={people} views={views} />
      {rows.length ? (
        <JobList jobs={rows} timezone={company.timezone} />
      ) : filters || query.page > 1 ? (
        <EmptyState title={t("jobs.emptySearch")} action={<Link href="/jobs" className={buttonClass({ variant: "outline" })}>{t("customers.reset")}</Link>} />
      ) : (
        <EmptyState title={t("jobs.emptyTitle")} hint={t("jobs.emptyHint")} action={<Link href="/jobs/new?done=1" className={buttonClass()}>{t("jobs.newDone")}</Link>} />
      )}
      <Pager path="/jobs" query={{ ...query, tab: query.tab === "all" ? undefined : query.tab }} page={query.page} pages={Math.ceil(total / JOB_PAGE)} />
    </>
  );
}
