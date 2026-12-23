"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, Plus } from "lucide-react";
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
import { AssistantPanel } from "./assistant-panel";
import { ItemRow, type JobForm } from "./item-row";
import { ItemSearch } from "./item-search";
import { readLine, readTotals } from "./read-form";

const newItem = (kind: ItemKind, item: Partial<ItemInput> & { name: string }): ItemInput => ({
  id: null, kind, description: "", quantity: "1", unit: "", price: "", cost: "", supplier: "", taxable: false,
  price_item_id: null, save_to_price: false, children: [], ...item,
});
const listedItem = (kind: ItemKind, item: PriceSuggestion) => newItem(kind, {
  name: item.name, description: item.description, unit: item.unit, price: centsToInput(item.price_cents),
  cost: centsToInput(item.cost_cents), supplier: item.suppliers[0]?.supplier ?? "", taxable: item.taxable, price_item_id: item.id,
});

/** The blocks of one option with its own total: labor, equipment, materials, warranty. A job has one option only. */
export function OptionBlocks({ form, option, prices, onPrices, templates, assistant, planned, ready, onDraft }: {
  form: JobForm;
  option: number;
  /** Prices in the price list now, for the lines that came from it. */
  prices: Listed;
  onPrices: (more: Listed) => void;
  templates: Template[];
  assistant: boolean;
  planned: boolean;
  ready: boolean;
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
    append(draft.items.map(({ kind, listed: x, name, description, quantity }) => ({
      ...(x ? listedItem(kind, x) : newItem(kind, { name, description })), quantity: String(quantity ?? 1),
    })));
    onDraft(draft);
  };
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
    <div className="grid gap-3">
      {assistant && ready && <AssistantPanel planned={planned} onAdd={addDraft} />}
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
            <div className="flex min-h-14 items-center gap-3 px-3">
              <h3 className={cn("font-semibold", !on && "text-muted-foreground")}>{t(`kinds.${kind}`)}</h3>
              <span className="ml-auto font-semibold tabular-nums">{on && (sum > 0 || (own.length > 0 && kind !== "warranty")) && formatCents(sum)}</span>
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
              <div role="group" aria-label={t(`kinds.${kind}`)}>
                {own.length > 0 && (
                  <ul className="divide-y border-t">
                    {items.fields.map((field, i) =>
                      field.kind === kind && (
                        <ItemRow
                          key={field.key}
                          form={form}
                          option={option}
                          index={i}
                          startOpen={i === fresh}
                          listed={field.price_item_id ? prices[field.price_item_id] : undefined}
                          showTax={showTax}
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
    </div>
  );
}
