import { getTranslations } from "next-intl/server";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import type { CustomerListQuery } from "@/schemas/customer";

/** A plain GET form: the filters live in the address, so a list can be bookmarked or sent. */
export async function CustomerFilters({ query, sources }: { query: CustomerListQuery; sources: string[] }) {
  const t = await getTranslations("customers");
  const nav = await getTranslations("nav");
  const active = query.filter !== "all" || query.type || query.source || query.sort !== "recent";
  return (
    <details className="group mb-4 rounded-xl border bg-card" open={Boolean(active)}>
      <summary className="flex min-h-11 cursor-pointer items-center px-4 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {t("filters")}
        <ChevronDown className="ml-auto size-5 text-muted-foreground group-open:rotate-180" aria-hidden />
      </summary>
      <form className="grid gap-3 p-4 pt-1 sm:grid-cols-2 lg:grid-cols-[2fr_repeat(4,1fr)_auto]" key={JSON.stringify(query)}>
        <Input name="q" type="search" defaultValue={query.q} aria-label={nav("search")} placeholder={nav("search")} />
        <NativeSelect name="filter" defaultValue={query.filter} aria-label={t("filters")} className="w-full">
          <Option value="all">{t("filterAll")}</Option>
          <Option value="needs_details">{t("filterNeedsDetails")}</Option>
          <Option value="do_not_service">{t("filterDoNotService")}</Option>
          <Option value="deleted">{t("filterDeleted")}</Option>
        </NativeSelect>
        <NativeSelect name="type" defaultValue={query.type ?? ""} aria-label={t("type")} className="w-full">
          <Option value="">{t("allTypes")}</Option>
          <Option value="homeowner">{t("homeowner")}</Option>
          <Option value="business">{t("business")}</Option>
        </NativeSelect>
        <NativeSelect name="source" defaultValue={query.source ?? ""} aria-label={t("source")} className="w-full">
          <Option value="">{t("allSources")}</Option>
          {sources.map((s) => (
            <Option key={s} value={s}>
              {s}
            </Option>
          ))}
        </NativeSelect>
        <NativeSelect name="sort" defaultValue={query.sort} aria-label={t("sortRecent")} className="w-full">
          <Option value="recent">{t("sortRecent")}</Option>
          <Option value="name">{t("sortName")}</Option>
        </NativeSelect>
        <Button type="submit" variant="secondary">
          {t("apply")}
        </Button>
      </form>
    </details>
  );
}
