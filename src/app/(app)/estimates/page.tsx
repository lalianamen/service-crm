import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader } from "@/components/panel";
import { LinkTabs } from "@/components/tabs";
import { buttonClass } from "@/components/ui/button";
import { formatCents } from "@/domain/money";
import { ListFilters } from "@/features/documents/list-filters";
import { EstimateList } from "@/features/documents/lists";
import { estimateListSchema, estimateTabs } from "@/schemas/document";
import { MANAGERS, requireCompany } from "@/server/context";
import { ESTIMATE_PAGE, findEstimates } from "@/server/estimates";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("estimates") };
}

export default async function EstimatesPage({ searchParams }: PageProps<"/estimates">) {
  const { company } = await requireCompany(MANAGERS);
  const query = estimateListSchema.parse(await searchParams);
  const [{ rows, total, sum }, t] = await Promise.all([findEstimates(query), getTranslations()]);
  const link = (tab: string) => `/estimates?${new URLSearchParams(Object.entries({ tab, q: query.q, from: query.from, to: query.to }).filter(([, v]) => v))}`;
  return (
    <>
      <PageHeader
        title={t("nav.estimates")}
        action={<Link href="/estimates/new" className={buttonClass()}><Plus aria-hidden />{t("estimates.new")}</Link>}
      />
      <LinkTabs label={t("nav.estimates")} tabs={estimateTabs.map((tab) => ({ href: link(tab), name: t(`estimates.tabs.${tab}`), active: tab === query.tab }))} />
      <ListFilters path="/estimates" query={query} label={t("jobs.search")} />
      {total > 0 && <p className="mb-3 text-muted-foreground tabular-nums">{t("estimates.found", { count: total })}, {formatCents(sum)}</p>}
      {rows.length ? <EstimateList estimates={rows} timezone={company.timezone} /> : <EmptyState title={t("estimates.empty")} hint={t("estimates.emptyHint")} />}
      <Pager path="/estimates" query={query} page={query.page} pages={Math.ceil(total / ESTIMATE_PAGE)} />
    </>
  );
}
