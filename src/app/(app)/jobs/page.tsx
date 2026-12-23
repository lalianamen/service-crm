import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader } from "@/components/panel";
import { LinkTabs } from "@/components/tabs";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { JobList } from "@/features/jobs/job-list";
import { jobListSchema, jobTabs } from "@/schemas/job";
import { requireCompany } from "@/server/context";
import { JOB_PAGE, listJobs, listMyJobs } from "@/server/jobs";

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
  const { rows, total } = await listJobs(query);
  return (
    <>
      <PageHeader title={t("jobs.title")} action={<span className="text-muted-foreground">{t("jobs.found", { count: total })}</span>} />
      <LinkTabs
        label={t("jobs.title")}
        tabs={jobTabs.map((tab) => ({
          href: `/jobs?${new URLSearchParams({ ...(tab !== "all" && { tab }), ...(query.q && { q: query.q }) })}`,
          name: t(`jobs.tabs.${tab}`),
          active: tab === query.tab,
        }))}
      />
      <form role="search" className="mb-4 flex gap-2" key={query.q}>
        {query.tab !== "all" && <input type="hidden" name="tab" value={query.tab} />}
        <Input name="q" type="search" defaultValue={query.q} aria-label={t("jobs.search")} placeholder={t("jobs.search")} />
        <Button type="submit" variant="secondary">{t("common.search")}</Button>
      </form>
      {rows.length ? (
        <JobList jobs={rows} timezone={company.timezone} />
      ) : query.q || query.tab !== "all" || query.page > 1 ? (
        <EmptyState title={t("jobs.emptySearch")} action={<Link href="/jobs" className={buttonClass({ variant: "outline" })}>{t("customers.reset")}</Link>} />
      ) : (
        <EmptyState title={t("jobs.emptyTitle")} hint={t("jobs.emptyHint")} action={<Link href="/jobs/new?done=1" className={buttonClass()}>{t("jobs.newDone")}</Link>} />
      )}
      <Pager path="/jobs" query={query} page={query.page} pages={Math.ceil(total / JOB_PAGE)} />
    </>
  );
}
