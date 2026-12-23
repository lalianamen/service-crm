import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Field } from "@/components/field";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Words and dates over a list of invoices or estimates. */
export async function ListFilters({ path, query, label }: { path: string; label: string; query: { tab: string; q: string; from: string; to: string } }) {
  const t = await getTranslations();
  return (
    <form role="search" className="mb-4 grid grid-cols-2 items-end gap-3 md:grid-cols-[1fr_10rem_10rem_auto]" key={JSON.stringify(query)}>
      {query.tab !== "all" && <input type="hidden" name="tab" value={query.tab} />}
      <Input name="q" type="search" defaultValue={query.q} aria-label={label} placeholder={label} className="col-span-2 md:col-span-1" />
      <Field id="f-from" label={t("jobs.from")}><Input id="f-from" name="from" type="date" defaultValue={query.from} /></Field>
      <Field id="f-to" label={t("jobs.to")}><Input id="f-to" name="to" type="date" defaultValue={query.to} /></Field>
      <div className="col-span-2 flex gap-2 md:col-span-1">
        <Button type="submit" variant="secondary">{t("common.search")}</Button>
        {(query.q || query.from || query.to) && <Link href={`${path}?tab=${query.tab}`} className={buttonClass({ variant: "outline" })}>{t("customers.reset")}</Link>}
      </div>
    </form>
  );
}
