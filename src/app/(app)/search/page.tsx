import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader } from "@/components/panel";
import { buttonClass } from "@/components/ui/button";
import { EstimateList, InvoiceList } from "@/features/documents/lists";
import { JobList } from "@/features/jobs/job-list";
import { formatPhone } from "@/lib/phone";
import { customerListSchema } from "@/schemas/customer";
import { MANAGERS, requireCompany } from "@/server/context";
import { listCustomers } from "@/server/customers";
import { findEstimates } from "@/server/estimates";
import { findInvoices } from "@/server/invoices";
import { listJobs } from "@/server/jobs";

const FEW = 5;

/** One search over customers and every document, by name, phone, address or number. */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const { company } = await requireCompany(MANAGERS);
  const { q } = customerListSchema.parse(await searchParams);
  const t = await getTranslations();
  if (!q) return <><PageHeader title={t("searchPage.title")} /><EmptyState title={t("searchPage.hint")} /></>;
  const [customers, jobs, estimates, invoices] = await Promise.all([listCustomers(customerListSchema.parse({ q })), listJobs({ q }), findEstimates({ q }, FEW), findInvoices({ q }, FEW)]);
  const section = (key: "customers" | "jobs" | "estimates" | "invoices", total: number, list: React.ReactNode) =>
    total > 0 && (
      <section aria-label={t(`nav.${key}`)} className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{t(`nav.${key}`)}</h2>
          {total > FEW && <Link href={`/${key}?q=${encodeURIComponent(q)}`} className={buttonClass({ variant: "ghost" })}>{t("searchPage.all", { count: total })}</Link>}
        </div>
        {list}
      </section>
    );
  const found = customers.total + jobs.total + estimates.total + invoices.total;
  return (
    <>
      <PageHeader title={`${t("searchPage.title")}: ${q}`} />
      {found === 0 && <EmptyState title={t("customers.emptySearch")} hint={t("customers.emptySearchHint")} />}
      <div className="grid gap-6">
        {section("customers", customers.total, (
          <ul className="divide-y rounded-xl border bg-card">
            {customers.rows.slice(0, FEW).map((c) => (
              <li key={c.id}>
                <Link href={`/customers/${c.id}`} className="block px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50">
                  <span className="block font-semibold break-words">{c.display_name}</span>
                  <span className="block text-sm break-words text-muted-foreground">{[c.phone && formatPhone(c.phone), c.address].filter(Boolean).join(", ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        ))}
        {section("jobs", jobs.total, <JobList jobs={jobs.rows.slice(0, FEW)} timezone={company.timezone} />)}
        {section("estimates", estimates.total, <EstimateList estimates={estimates.rows} timezone={company.timezone} />)}
        {section("invoices", invoices.total, <InvoiceList invoices={invoices.rows} company={company.name} />)}
      </div>
    </>
  );
}
