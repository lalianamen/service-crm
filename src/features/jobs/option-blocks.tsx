"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { BookOpen, ChevronDown, List, Plus, Text, WandSparkles } from "lucide-react";
import { useFieldArray, useWatch } from "react-hook-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { blockShows, itemKinds, type ItemKind } from "@/domain/blocks";
import { centsToInput, formatCents, lineTotal } from "@/domain/money";
import { cn } from "@/lib/utils";
import type { ItemInput } from "@/schemas/job";
import type { AssistantDraft } from "@/server/assistant-actions";
import type { Listed, PriceSuggestion } from "@/server/price";
import type { Template } from "@/server/templates";
import type en from "../../../messages/en.json";
import { ItemRow, type JobForm } from "./item-row";
import { ItemSearch } from "./item-search";
import { MagicButton, MagicLines } from "./magic";
import { readLine, readTotals } from "./read-form";

const newItem = (kind: ItemKind, item: Partial<ItemInput> & { name: string }): ItemInput => ({
  id: null, kind, description: "", quantity: "1", unit: "", price: "", cost: "", supplier: "", taxable: false,
  price_item_id: null, save_to_price: false, children: [], ...item,
});
const listedItem = (kind: ItemKind, item: PriceSuggestion) => newItem(kind, {
  name: item.name, description: item.description, unit: item.unit, price: centsToInput(item.price_cents),
  cost: centsToInput(item.cost_cents), supplier: item.suppliers[0]?.supplier ?? "", taxable: item.taxable, price_item_id: item.id,
});

const wide = "(min-width: 64rem)";
const watchWidth = (changed: () => void) => {
  const query = window.matchMedia(wide);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** The blocks of one option with its own total: labor, equipment, materials, warranty. A job has one option only. */
export function OptionBlocks({ form, option, prices, onPrices, templates, assistant, planned, ready, onDraft, head }: {
  form: JobForm;
  option: number;
  /** Prices in the price list now, for the lines that came from it. */
  prices: Listed;
  onPrices: (more: Listed) => void;
  templates: Template[];
  assistant: boolean;
  planned: boolean;
  ready: boolean;
  /** The title of the document, between the assistant of the whole document and the lines. */
  head: ReactNode;
  onDraft: (draft: AssistantDraft) => void;
}) {
  const t = useTranslations();
  const base = `options.${option}` as const;
  const { control, register, setValue, getValues } = form;
  const items = useFieldArray({ control, name: `${base}.items`, keyName: "key" });
  const value = useWatch({ control, name: base });
  // the block where a new position is being chosen, and the line added last: it opens for editing
  const [adding, setAdding] = useState<ItemKind>();
  const [fresh, setFresh] = useState<number>();
  // the assistant is open for one block or for the whole document
  const [magic, setMagic] = useState<ItemKind | "all">();
  // all the lines open with their descriptions on a computer, one short row for each on a phone; the person may turn it over
  const roomy = useSyncExternalStore(watchWidth, () => window.matchMedia(wide).matches, () => false);
  const [chosenView, setChosenView] = useState<boolean>();
  const full = chosenView ?? roomy;
  const totals = readTotals(value);
  const showTax = value.tax_rate.trim() !== "" && value.tax_rate.trim() !== "0";
  const errors = form.formState.errors.options?.[option];

  const switchOn = (kinds: ItemKind[]) => {
    const off = getValues(`${base}.off`);
    if (off.some((k) => kinds.includes(k))) setValue(`${base}.off`, off.filter((k) => !kinds.includes(k)), { shouldDirty: true });
  };
  const append = (list: ItemInput[]) => {
    switchOn(list.map((i) => i.kind));
    items.append(list, { shouldFocus: false });
  };
  const add = (item: ItemInput) => {
    setFresh(getValues(`${base}.items`).length);
    append([item]);
  };
  const addDraft = (draft: AssistantDraft) => {
    onPrices(Object.fromEntries(draft.items.flatMap(({ listed: x }) => (x ? [[x.id, x]] : []))));
    append(draft.items.map(({ kind, listed: x, name, description, term, quantity }) => ({
      ...(x ? listedItem(kind, x) : newItem(kind, { name, unit: term })),
      description: [x?.description, description].filter(Boolean).join("\n"), quantity: String(quantity ?? 1),
    })));
    if (magic === "all") onDraft(draft);
    setMagic(undefined);
  };
  const helper = (kind: ItemKind | null) => (
    <MagicLines kind={kind} planned={planned} available={assistant} onAdd={addDraft} onClose={() => setMagic(undefined)}
      filled={() => getValues(`${base}.items`).filter((i) => !kind || i.kind === kind).map((i) => i.name)} />
  );
  const problem = (field: "discount" | "tax_rate") => {
    const code = errors?.[field]?.message;
    return code ? t(`fieldErrors.${code as keyof typeof en.fieldErrors}`) : undefined;
  };
  const money = (field: "discount" | "tax_rate", label: string) => (
    <Field id={field} label={label} error={problem(field)}>
      <Input id={field} inputMode="decimal" autoComplete="off" aria-invalid={problem(field) ? true : undefined} aria-describedby={problem(field) ? `${field}-error` : undefined}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} {...register(`${base}.${field}`)} />
    </Field>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {magic === "all" ? helper(null) : (
        <Button type="button" variant="outline" size="lg" className="h-auto min-h-12 justify-self-start border-primary/40 whitespace-normal text-primary" disabled={!ready} onClick={() => setMagic("all")}>
          <WandSparkles aria-hidden />{t("assistant.open")}
        </Button>
      )}
      {head}
      <section className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border bg-card p-3 md:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="mr-auto text-lg font-semibold">{t("jobs.items")}</h2>
        <Link href="/price-book" target="_blank" className="inline-flex min-h-11 items-center gap-2 text-primary underline-offset-4 hover:underline"><BookOpen className="size-5" aria-hidden />{t("nav.priceBook")}</Link>
        <div role="group" aria-label={t("blocks.view")} className="flex rounded-lg border p-0.5">
          {([[false, List, "viewShort"], [true, Text, "viewFull"]] as const).map(([value, Icon, name]) => (
            <button key={name} type="button" aria-pressed={full === value} aria-label={t(`blocks.${name}`)} title={t(`blocks.${name}`)}
              onClick={() => { setFresh(undefined); setChosenView(value); }}
              className="grid size-11 place-items-center rounded-md text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-secondary aria-pressed:text-secondary-foreground">
              <Icon className="size-5" aria-hidden />
            </button>
          ))}
        </div>
      </div>
      {templates.length > 0 && (
        <Field id="template" label={t("templates.use")}>
          <NativeSelect
            id="template"
            className="w-full"
            value=""
            disabled={!ready}
            onChange={(e) => {
              const chosen = templates.find((x) => x.id === e.target.value);
              if (chosen) append(structuredClone(chosen.items));
            }}
          >
            <Option value="">{t("templates.choose")}</Option>
            {templates.map((x) => <Option key={x.id} value={x.id}>{x.name}</Option>)}
          </NativeSelect>
        </Field>
      )}

      {itemKinds.map((kind) => {
        const own = value.items.filter((i) => i.kind === kind);
        const on = !value.off.includes(kind);
        const broken = items.fields.some((f, i) => f.kind === kind && errors?.items?.[i]);
        const sum = own.reduce((all, i) => all + lineTotal(readLine(i)), 0);
        return (
          <section key={kind} className={cn("rounded-lg border", !on && "border-dashed bg-muted/40")}>
            <div className="flex min-h-14 items-center gap-1 px-3">
              <h3 className={cn("min-w-0 truncate font-semibold", !on && "text-muted-foreground")}>{t(`kinds.${kind}`)}</h3>
              <span className="ml-auto font-semibold tabular-nums">{on && (sum > 0 || (own.length > 0 && kind !== "warranty")) && formatCents(sum)}</span>
              {on && <MagicButton label={t("assistant.titleOf", { kind: t(`kinds.${kind}`) })} open={magic === kind} disabled={!ready} onClick={() => setMagic(magic === kind ? undefined : kind)} />}
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={t("blocks.on", { kind: t(`kinds.${kind}`) })}
                disabled={!ready}
                onClick={() => (on ? setValue(`${base}.off`, [...value.off, kind], { shouldDirty: true }) : switchOn([kind]))}
                className="group -mr-1 grid size-12 place-items-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex h-6 w-10 items-center rounded-full bg-muted-foreground/50 p-0.5 transition-colors group-aria-checked:bg-primary">
                  <span className="size-5 rounded-full bg-white transition-transform group-aria-checked:translate-x-4" />
                </span>
              </button>
            </div>
            {!on && !broken ? (
              <p className="px-3 pb-3 text-sm text-muted-foreground">{t("blocks.offNote")}{own.length > 0 && ` ${t("blocks.kept", { count: own.length })}`}</p>
            ) : (
              <>
              {magic === kind && <div className="px-3 pb-3">{helper(kind)}</div>}
              <div role="group" aria-label={t(`kinds.${kind}`)}>
                {own.length > 0 && (
                  <ul className="divide-y border-t">
                    {items.fields.map((field, i) =>
                      field.kind === kind && (
                        <ItemRow
                          key={`${field.key}:${full}`}
                          full={full}
                          form={form}
                          option={option}
                          index={i}
                          startOpen={i === fresh}
                          listed={field.price_item_id ? prices[field.price_item_id] : undefined}
                          showTax={showTax}
                          planned={planned}
                          assistant={assistant}
                          onCopy={() => {
                            const { children, ...line } = getValues(`${base}.items.${i}`);
                            setFresh(undefined);
                            items.insert(i + 1, { ...line, id: null, children: children.map((c) => ({ ...c, id: null })) }, { shouldFocus: false });
                          }}
                          onRemove={() => {
                            setFresh(undefined);
                            items.remove(i);
                          }}
                        />
                      ),
                    )}
                  </ul>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t p-3">
                  {adding === kind ? (
                    <div className="basis-full">
                      <ItemSearch
                        kind={kind}
                        onClose={() => setAdding(undefined)}
                        onPick={(item) => {
                          onPrices({ [item.id]: item });
                          add(listedItem(kind, item));
                        }}
                        onType={(typed) => add(newItem(kind, { name: typed }))}
                      />
                    </div>
                  ) : (
                    <Button type="button" variant="outline" disabled={!ready} onClick={() => setAdding(kind)}><Plus aria-hidden />{t(`blocks.add_${kind}`)}</Button>
                  )}
                  {own.length > 0 && (
                    <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
                      {t("blocks.show")}
                      <NativeSelect aria-label={t("blocks.showOf", { kind: t(`kinds.${kind}`) })} className="text-foreground" {...register(`show.${kind}`)}>
                        {blockShows.map((x) => <Option key={x} value={x}>{t(`blocks.${x}`)}</Option>)}
                      </NativeSelect>
                    </label>
                  )}
                </div>
              </div>
              </>
            )}
          </section>
        );
      })}

      <details className="group" open={Boolean(problem("discount") || problem("tax_rate")) || undefined}>
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <ChevronDown className="size-5 group-open:rotate-180" aria-hidden />{t("blocks.discountTax")}
        </summary>
        <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
          {money("discount", t("jobs.discount"))}
          <Field id="discount_type" label={t("jobs.discountType")}>
            <NativeSelect id="discount_type" className="w-full" {...register(`${base}.discount_type`)}>
              <Option value="amount">{t("jobs.amount")}</Option>
              <Option value="percent">{t("jobs.percent")}</Option>
            </NativeSelect>
          </Field>
          {money("tax_rate", t("jobs.taxRate"))}
        </div>
      </details>

      <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-t pt-3 tabular-nums" aria-live="polite">
        {(totals.discount > 0 || totals.tax > 0) && (
          <>
            <dt className="text-muted-foreground">{t("jobs.subtotal")}</dt>
            <dd className="text-right">{formatCents(totals.subtotal)}</dd>
          </>
        )}
        {totals.discount > 0 && (
          <>
            <dt className="text-muted-foreground">{t("jobs.discount")}</dt>
            <dd className="text-right">−{formatCents(totals.discount)}</dd>
          </>
        )}
        {totals.tax > 0 && (
          <>
            <dt className="text-muted-foreground">{t("jobs.tax")}</dt>
            <dd className="text-right">{formatCents(totals.tax)}</dd>
          </>
        )}
        <dt className="text-xl font-semibold">{t("jobs.total")}</dt>
        <dd className="text-right text-xl font-semibold">{formatCents(totals.total)}</dd>
      </dl>
      </section>
    </div>
  );
}
