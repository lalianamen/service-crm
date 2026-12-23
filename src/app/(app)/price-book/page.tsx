import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus, Star } from "lucide-react";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { LinkTabs } from "@/components/tabs";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { formatCents } from "@/domain/money";
import { itemKinds } from "@/schemas/job";
import { priceListSchema } from "@/schemas/price";
import { listPriceItems, PRICE_PAGE } from "@/server/price";
import { setPriceItemDeleted } from "@/server/price-actions";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("priceBook") };
}

export default async function PriceBookPage({ searchParams }: PageProps<"/price-book">) {
  const query = priceListSchema.parse(await searchParams);
  const { rows, total, categories } = await listPriceItems(query);
  const t = await getTranslations();
  const filtered = query.q || query.category || query.filter !== "all" || query.page > 1;
  const tool = "inline-flex min-h-11 items-center text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
  const add = (
    <Link href={`/price-book/new?kind=${query.kind}`} className={buttonClass()}>
      <Plus aria-hidden />
      {t("price.new")}
    </Link>
  );
  return (
    <>
      <PageHeader title={t("nav.priceBook")} action={add} />
      <nav aria-label={t("price.tools")} className="mb-4 flex flex-wrap gap-x-5 gap-y-1">
        {([["import", `/price-book/import?kind=${query.kind}`], ["change", `/price-book/change?kind=${query.kind}`], ["categories", `/price-book/categories?kind=${query.kind}`], ["suppliers", "/price-book/suppliers"], ["templates", "/price-book/templates"]] as const).map(([key, href]) => (
          <Link key={key} href={href} className={tool}>{t(`price.${key}`)}</Link>
        ))}
        <a href={`/price-book/export?kind=${query.kind}`} download className={tool}>{t("price.export")}</a>
      </nav>
      <LinkTabs
        label={t("price.kind")}
        tabs={itemKinds.map((kind) => ({ href: `/price-book?kind=${kind}`, name: t(`kinds.${kind}`), active: kind === query.kind }))}
      />
      <form className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-[2fr_1fr_1fr_auto]" key={JSON.stringify(query)}>
        <input type="hidden" name="kind" value={query.kind} />
        <Input name="q" type="search" defaultValue={query.q} aria-label={t("price.search")} placeholder={t("price.search")} className="col-span-2 md:col-span-1" />
        <NativeSelect name="category" defaultValue={query.category ?? ""} aria-label={t("price.category")} className="w-full">
          <Option value="">{t("price.allCategories")}</Option>
          {categories.map((c) => <Option key={c.id} value={c.id}>{c.name}</Option>)}
        </NativeSelect>
        <NativeSelect name="filter" defaultValue={query.filter} aria-label={t("customers.filters")} className="w-full">
          <Option value="all">{t("price.filterAll")}</Option>
          <Option value="no_price">{t("price.filterNoPrice")}</Option>
          <Option value="favorite">{t("price.filterFavorite")}</Option>
          <Option value="deleted">{t("price.filterDeleted")}</Option>
        </NativeSelect>
        <Button type="submit" variant="secondary" className="col-span-2 md:col-span-1">{t("common.apply")}</Button>
      </form>
      {rows.length === 0 ? (
        filtered ? (
          <EmptyState
            title={t("price.emptySearch")}
            action={<Link href={`/price-book?kind=${query.kind}`} className={buttonClass({ variant: "outline" })}>{t("customers.reset")}</Link>}
          />
        ) : (
          <EmptyState title={t("price.emptyTitle")} hint={t("price.emptyHint")} action={add} />
        )
      ) : (
        <>
          <p className="mb-2 text-sm text-muted-foreground">{t("price.found", { count: total })}</p>
          <ul className="divide-y rounded-xl border bg-card">
            {rows.map((item) => (
              <li key={item.id} className="flex items-center gap-2 pr-3">
                <Link
                  href={`/price-book/${item.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium break-words">
                      {item.favorite && <Star className="mr-1 inline size-4 fill-current text-primary" aria-label={t("price.filterFavorite")} />}
                      {item.name}
                    </span>
                    <span className="block text-sm text-muted-foreground">{[item.category, item.code].filter(Boolean).join(", ")}</span>
                    {item.suppliers.length > 0 && (
                      <span className="block text-sm text-muted-foreground">
                        {t("price.cheapest", { name: item.suppliers[0].supplier, price: formatCents(item.suppliers[0].cost_cents), more: item.suppliers.length - 1 })}
                      </span>
                    )}
                  </span>
                  {item.price_cents === null ? (
                    <Badge className="bg-warning text-warning-foreground">{t("price.noPrice")}</Badge>
                  ) : (
                    <span className="text-right font-semibold tabular-nums">
                      {formatCents(item.price_cents)}
                      {item.unit && <span className="font-normal text-muted-foreground"> / {item.unit}</span>}
                    </span>
                  )}
                </Link>
                {item.deleted_at && (
                  <form action={setPriceItemDeleted}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="deleted" value="false" />
                    <SubmitButton variant="outline">{t("common.restore")}</SubmitButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <Pager path="/price-book" query={query} page={query.page} pages={Math.ceil(total / PRICE_PAGE)} />
    </>
  );
}
