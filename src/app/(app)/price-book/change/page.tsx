import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Panel } from "@/components/panel";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { formatCents } from "@/domain/money";
import { ApplyChange } from "@/features/price/apply-change";
import { itemKinds } from "@/schemas/job";
import { changeSchema, roundings } from "@/schemas/price";
import { getCategories, previewChange } from "@/server/price";

const SHOWN = 200;

/** First shows every old and new price, then writes exactly these. */
export default async function ChangePage({ searchParams }: PageProps<"/price-book/change">) {
  const { kind, category, percent, round } = changeSchema.parse(await searchParams);
  const [categories, t] = await Promise.all([getCategories(kind), getTranslations()]);
  const rows = percent === undefined ? null : await previewChange({ kind, category, percent, round });
  const changed = rows?.filter((r) => r.old_cents !== r.new_cents) ?? [];
  return (
    <>
      <PageHeader title={t("price.change")} />
      <div className="grid gap-4">
        <Panel>
          <form className="grid grid-cols-2 gap-3 md:grid-cols-4" key={JSON.stringify([kind, category, percent, round])}>
            <Field id="kind" label={t("price.kind")}>
              <NativeSelect id="kind" name="kind" defaultValue={kind} className="w-full">
                {itemKinds.map((k) => <Option key={k} value={k}>{t(`kinds.${k}`)}</Option>)}
              </NativeSelect>
            </Field>
            <Field id="category" label={t("price.category")}>
              <NativeSelect id="category" name="category" defaultValue={category ?? ""} className="w-full">
                <Option value="">{t("price.allCategories")}</Option>
                {categories.map((c) => <Option key={c.id} value={c.id}>{c.name}</Option>)}
              </NativeSelect>
            </Field>
            <Field id="percent" label={t("price.percent")} hint={t("price.percentHint")}>
              <Input id="percent" name="percent" defaultValue={percent} required inputMode="text" placeholder="5" autoComplete="off" />
            </Field>
            <Field id="round" label={t("price.round")}>
              <NativeSelect id="round" name="round" defaultValue={round} className="w-full">
                {roundings.map((r) => <Option key={r} value={r}>{r === "1" ? t("price.roundCent") : formatCents(Number(r))}</Option>)}
              </NativeSelect>
            </Field>
            <Button type="submit" variant="secondary" className="col-span-2 md:col-span-1">{t("price.showChange")}</Button>
          </form>
        </Panel>
        {rows && !changed.length && <EmptyState title={t("price.nothingToChange")} />}
        {rows && changed.length > 0 && (
          <Panel title={t("price.willChange", { count: changed.length })}>
            <ul className="mb-4 divide-y">
              {changed.slice(0, SHOWN).map((r) => (
                <li key={r.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">{r.name}</span>
                  <span className="text-right whitespace-nowrap tabular-nums">{formatCents(r.old_cents)} → <b>{formatCents(r.new_cents)}</b></span>
                </li>
              ))}
            </ul>
            {changed.length > SHOWN && <p className="mb-4 text-sm text-muted-foreground">{t("price.andMore", { count: changed.length - SHOWN })}</p>}
            <ApplyChange
              fields={{ kind, category: category ?? "", percent: String(percent), round, expected: String(rows.reduce((sum, r) => sum + r.old_cents, 0)) }}
              label={t("price.applyChange", { count: changed.length })}
            />
          </Panel>
        )}
      </div>
    </>
  );
}
