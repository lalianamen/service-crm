import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader } from "@/components/panel";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { CustomerFilters } from "@/features/customers/filters";
import { formatCents } from "@/domain/money";
import { formatPhone } from "@/lib/phone";
import { customerListSchema, type CustomerListQuery } from "@/schemas/customer";
import { listCustomers, PAGE_SIZE } from "@/server/customers";

export async function generateMetadata() {
  return { title: (await getTranslations("customers"))("title") };
}

function pageHref(query: CustomerListQuery, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...query, page: page > 1 ? page : "" })) if (value) params.set(key, String(value));
  return `/customers?${params}`;
}

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const query = customerListSchema.parse(await searchParams);
  const { rows, total, sources } = await listCustomers(query);
  const t = await getTranslations("customers");
  const common = await getTranslations("common");
  const filtered = query.q || query.filter !== "all" || query.type || query.source || query.page > 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <>
      <PageHeader title={t("title")} action={<span className="text-muted-foreground">{t("found", { count: total })}</span>} />
      <CustomerFilters query={query} sources={sources} />
      {rows.length === 0 ? (
        filtered ? (
          <EmptyState
            title={t("emptySearch")}
            hint={t("emptySearchHint")}
            action={<Link href="/customers" className={buttonClass({ variant: "outline" })}>{t("reset")}</Link>}
          />
        ) : (
          <EmptyState title={t("emptyTitle")} action={<Link href="/customers/new" className={buttonClass()}>{t("new")}</Link>} />
        )
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((c) => (
            <li key={c.id}>
              <Link
                href={`/customers/${c.id}`}
                className="grid gap-x-4 gap-y-1 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 md:grid-cols-[1.4fr_1fr_1.6fr_9rem] md:items-center"
              >
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{c.display_name}</span>
                  {c.company_name && c.company_name !== c.display_name && (
                    <span className="block text-sm text-muted-foreground">{c.company_name}</span>
                  )}
                </span>
                <span className="min-w-0 text-sm">
                  <span className="block">{c.phone ? formatPhone(c.phone) : <span className="text-muted-foreground">{t("noPhone")}</span>}</span>
                  {c.email && <span className="block truncate text-muted-foreground">{c.email}</span>}
                </span>
                <span className="min-w-0 text-sm text-muted-foreground">
                  {c.address && <span className="block break-words">{c.address}</span>}
                  {c.source && <span className="block">{t("source")}: {c.source}</span>}
                </span>
                <span className="flex flex-wrap gap-1.5 md:justify-end">
                  {c.debt > 0 && <Badge variant="outline" className="tabular-nums">{t("owes", { sum: formatCents(c.debt) })}</Badge>}
                  {c.do_not_service && <Badge variant="destructive">{t("doNotService")}</Badge>}
                  {c.needs_details && <Badge className="bg-warning text-warning-foreground">{t("needsDetails")}</Badge>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && rows.length > 0 && (
        <nav className="mt-4 flex items-center justify-between gap-3" aria-label={t("page", { page: query.page, pages })}>
          {query.page > 1 ? (
            <Link href={pageHref(query, query.page - 1)} className={buttonClass({ variant: "outline" })}>{common("prev")}</Link>
          ) : <span />}
          <span className="text-sm text-muted-foreground">{t("page", { page: query.page, pages })}</span>
          {query.page < pages ? (
            <Link href={pageHref(query, query.page + 1)} className={buttonClass({ variant: "outline" })}>{common("next")}</Link>
          ) : <span />}
        </nav>
      )}
    </>
  );
}
