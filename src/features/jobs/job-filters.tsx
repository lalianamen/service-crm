import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronDown, Download } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { Field } from "@/components/field";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { jobQueryString, type JobListQuery } from "@/schemas/job";
import { deleteView, saveView } from "@/server/job-actions";
import type { JobWords } from "@/server/jobs";
import { NameForm } from "./name-form";

/** Filters live in the address, so a set of them can be saved, sent and opened again. */
export async function JobFilters({ query, words, people, views }: {
  query: JobListQuery;
  words: JobWords;
  people: { id: string; name: string }[];
  views: { id: string; name: string; query: string }[];
}) {
  const t = await getTranslations();
  const current = jobQueryString(query);
  const count = [query.from || query.to, query.person, query.min || query.max, query.source, query.type, query.tag, query.callback, query.pay, query.sort].filter(Boolean).length;
  const select = (name: "person" | "source" | "type" | "tag", label: string, options: { value: string; name: string }[]) =>
    options.length > 0 && (
      <Field id={`f-${name}`} label={label}>
        <NativeSelect id={`f-${name}`} name={name} defaultValue={query[name]} className="w-full">
          <Option value="">{t("common.all")}</Option>
          {options.map((o) => <Option key={o.value} value={o.value}>{o.name}</Option>)}
        </NativeSelect>
      </Field>
    );
  const plain = (list: string[]) => list.map((x) => ({ value: x, name: x }));
  const text = (name: "from" | "to" | "min" | "max", label: string, type = "text") => (
    <Field id={`f-${name}`} label={label}>
      <Input id={`f-${name}`} name={name} type={type} inputMode={type === "text" ? "decimal" : undefined} defaultValue={query[name]} autoComplete="off" />
    </Field>
  );
  const view = views.find((v) => v.query === current);
  return (
    <div className="mb-4 grid gap-3">
      {views.length > 0 && (
        <nav aria-label={t("jobs.views")} className="flex flex-wrap gap-2">
          {views.map((v) => (
            <Link key={v.id} href={`/jobs?${v.query}`} aria-current={v === view ? "page" : undefined} className={buttonClass({ variant: v === view ? "secondary" : "outline" })}>{v.name}</Link>
          ))}
        </nav>
      )}
      <form role="search" className="grid gap-3" key={current}>
        {query.tab !== "all" && <input type="hidden" name="tab" value={query.tab} />}
        <div className="flex gap-2">
          <Input name="q" type="search" defaultValue={query.q} aria-label={t("jobs.search")} placeholder={t("jobs.search")} />
          <Button type="submit" variant="secondary">{t("common.search")}</Button>
        </div>
        <details className="group rounded-xl border bg-card">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            {t("customers.filters")}{count > 0 && ` (${count})`}
            <ChevronDown className="ml-auto size-5 text-muted-foreground group-open:rotate-180" aria-hidden />
          </summary>
          <div className="grid grid-cols-2 gap-3 p-4 pt-2 md:grid-cols-4">
            {text("from", t("jobs.from"), "date")}
            {text("to", t("jobs.to"), "date")}
            {text("min", t("jobs.min"))}
            {text("max", t("jobs.max"))}
            {select("person", t("jobs.assignees"), people.map((p) => ({ value: p.id, name: p.name })))}
            {select("type", t("jobs.type"), plain(words.types))}
            {select("source", t("customers.source"), plain(words.sources))}
            {select("tag", t("jobs.tags"), plain(words.tags))}
            <Field id="f-pay" label={t("payments.title")}>
              <NativeSelect id="f-pay" name="pay" defaultValue={query.pay} className="w-full">
                <Option value="">{t("common.all")}</Option>
                <Option value="debt">{t("payments.debt")}</Option>
                {(["overdue", "paid", "not_invoiced"] as const).map((s) => <Option key={s} value={s}>{t(`payStatuses.${s}`)}</Option>)}
              </NativeSelect>
            </Field>
            <Field id="f-sort" label={t("jobs.sort")}>
              <NativeSelect id="f-sort" name="sort" defaultValue={query.sort} className="w-full">
                <Option value="">{t("jobs.sortNew")}</Option>
                <Option value="date">{t("jobs.sortDate")}</Option>
                <Option value="sum">{t("jobs.sortSum")}</Option>
                <Option value="customer">{t("jobs.sortCustomer")}</Option>
              </NativeSelect>
            </Field>
            <label className="flex min-h-11 items-center gap-3 self-end">
              <input type="checkbox" name="callback" value="1" defaultChecked={query.callback === "1"} className="size-5 accent-primary" />
              {t("jobs.onlyCallbacks")}
            </label>
            <div className="col-span-full flex flex-wrap gap-3">
              <Button type="submit">{t("common.apply")}</Button>
              {current && <Link href="/jobs" className={buttonClass({ variant: "outline" })}>{t("customers.reset")}</Link>}
            </div>
          </div>
        </details>
      </form>
      <div className="flex flex-wrap items-start gap-3">
        {/* a plain link: the answer is a file */}
        <a href={`/jobs/export?${current}`} download className={buttonClass({ variant: "outline" })}><Download aria-hidden />{t("jobs.export")}</a>
        {view ? (
          <ConfirmAction variant="outline" label={t("jobs.deleteView")} title={t("jobs.deleteViewConfirm", { name: view.name })} hint={t("jobs.deleteViewHint")} fields={{ id: view.id }} action={deleteView} />
        ) : (
          current && <NameForm label={t("jobs.viewName")} submit={t("jobs.saveView")} max={60} fields={{ query: current }} action={saveView} />
        )}
      </div>
    </div>
  );
}
