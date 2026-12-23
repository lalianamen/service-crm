import { getTranslations } from "next-intl/server";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader } from "@/components/panel";
import { LinkTabs } from "@/components/tabs";
import { formatCents } from "@/domain/money";
import { ListFilters } from "@/features/documents/list-filters";
import { InvoiceList } from "@/features/documents/lists";
import { invoiceListSchema, invoiceTabs } from "@/schemas/document";
import { MANAGERS, requireCompany } from "@/server/context";
import { findInvoices, INVOICE_PAGE } from "@/server/invoices";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("invoices") };
}

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const { company } = await requireCompany(MANAGERS);
  const query = invoiceListSchema.parse(await searchParams);
  const [{ rows, total, sum, balance }, t] = await Promise.all([findInvoices(query), getTranslations()]);
  const link = (tab: string) => `/invoices?${new URLSearchParams(Object.entries({ tab, q: query.q, from: query.from, to: query.to }).filter(([, v]) => v))}`;
  return (
    <>
      <PageHeader
        title={t("nav.invoices")}
        action={
          <span className="text-muted-foreground tabular-nums">
            {t("invoices.found", { count: total })}{sum > 0 && `, ${formatCents(sum)}`}{balance > 0 && `, ${t("invoices.owed", { sum: formatCents(balance) })}`}
          </span>
        }
      />
      <LinkTabs label={t("nav.invoices")} tabs={invoiceTabs.map((tab) => ({ href: link(tab), name: t(`invoices.tabs.${tab}`), active: tab === query.tab }))} />
      <ListFilters path="/invoices" query={query} label={t("jobs.search")} />
      {rows.length ? <InvoiceList invoices={rows} company={company.name} /> : <EmptyState title={t("invoices.empty")} hint={t("invoices.emptyHint")} />}
      <Pager path="/invoices" query={query} page={query.page} pages={Math.ceil(total / INVOICE_PAGE)} />
    </>
  );
}
