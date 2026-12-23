"use client";

import { useTranslations } from "next-intl";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { useFieldArray, useWatch, type FieldPath, type UseFormReturn } from "react-hook-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { centsToInput, formatCents, lineTotal, parseCents } from "@/domain/money";
import type { JobData, JobInput } from "@/schemas/job";
import type { Listed } from "@/server/price";
import type en from "../../../messages/en.json";
import { readLine } from "./read-form";

export type JobForm = UseFormReturn<JobInput, unknown, JobData>;

/** One line of a block. `listed` is the same item in the price list: undefined for a line that is not there. */
export function ItemRow({ form, index, listed, showTax, onRemove }: {
  form: JobForm;
  index: number;
  listed: Listed[string] | undefined;
  showTax: boolean;
  onRemove: () => void;
}) {
  const t = useTranslations("jobs");
  const kinds = useTranslations("kinds");
  const price = useTranslations("price");
  const errors = useTranslations("fieldErrors");
  const common = useTranslations("common");
  const { register, control, setValue } = form;
  const item = useWatch({ control, name: `items.${index}` });
  const children = useFieldArray({ control, name: `items.${index}.children`, keyName: "key" });
  if (!item) return null;

  const base = `items.${index}` as const;
  const message = (name: FieldPath<JobInput>) => {
    const code = form.getFieldState(name, form.formState).error?.message;
    return code ? errors(code as keyof typeof en.fieldErrors) : undefined;
  };
  const text = (name: FieldPath<JobInput>, label: string, props: React.ComponentProps<"input"> = {}) => {
    const id = name.replaceAll(".", "-");
    const error = message(name);
    return (
      <Field id={id} label={label} error={error} className={props.className}>
        <Input
          id={id}
          autoComplete="off"
          inputMode={props.inputMode}
          list={props.list}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          {...register(name)}
        />
      </Field>
    );
  };
  const line = readLine(item);
  const byChildren = line.children?.some((c) => c.price_cents > 0);
  const cents = byChildren ? lineTotal(line) : parseCents(item.price);
  const differs = listed !== undefined && Boolean(cents) && cents !== listed.price_cents;
  const bought = item.kind !== "service";
  const cost = parseCents(item.cost);
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const newOffer = bought && listed !== undefined && item.supplier.trim() !== "" && typeof cost === "number"
    && !listed.suppliers.some((o) => same(o.supplier, item.supplier) && o.cost_cents === cost);
  const offer = item.price_item_id === null || differs || newOffer;
  const isNew = item.price_item_id === null;
  const tax = (name: `items.${number}.taxable` | `items.${number}.children.${number}.taxable`) => (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" className="size-5 accent-primary" {...register(name)} />
      {price("taxable")}
    </label>
  );

  return (
    <li className="grid gap-3 rounded-lg border p-3">
      <div className="flex items-end gap-2">
        {text(`${base}.name`, t("itemName"), { className: "min-w-0 flex-1" })}
        <Button type="button" variant="ghost" size="icon" aria-label={`${common("clear")}: ${item.name}`} onClick={onRemove}>
          <X aria-hidden />
        </Button>
      </div>
      {!byChildren && (
        <div className="grid grid-cols-[4.5rem_1fr_auto] items-start gap-3">
          {text(`${base}.quantity`, t("quantity"), { inputMode: "decimal" })}
          {text(`${base}.price`, t("price"), { inputMode: "decimal" })}
          <p className="grid gap-1.5 text-right">
            <span className="text-sm leading-none font-medium">{t("lineTotal")}</span>
            <span className="grid h-11 content-center font-semibold tabular-nums">{formatCents(lineTotal(line))}</span>
          </p>
        </div>
      )}
      {bought && (
        <div className="grid gap-2">
          {listed && listed.suppliers.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={t("offers")}>
              {listed.suppliers.map((o) => (
                <li key={o.supplier}>
                  <button
                    type="button"
                    aria-pressed={same(o.supplier, item.supplier)}
                    onClick={() => {
                      setValue(`${base}.supplier`, o.supplier, { shouldDirty: true });
                      setValue(`${base}.cost`, centsToInput(o.cost_cents), { shouldDirty: true });
                    }}
                    className="flex min-h-11 flex-wrap items-center gap-x-2 rounded-lg border px-3 py-1 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-secondary"
                  >
                    <span className="break-words">{o.supplier}</span>
                    <span className="font-semibold tabular-nums">{formatCents(o.cost_cents)}</span>
                    {o.cost_cents === listed.suppliers[0].cost_cents && listed.suppliers.length > 1 && <span className="text-xs font-semibold text-primary">{t("lowest")}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-2 items-start gap-3">
            {text(`${base}.supplier`, t("supplier"), { list: "suppliers" })}
            {text(`${base}.cost`, t("buyPrice"), { inputMode: "decimal" })}
          </div>
        </div>
      )}
      {offer && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-secondary px-3 py-1.5 text-sm text-secondary-foreground">
          {!item.save_to_price && <span>{isNew ? t("notInPrice") : differs ? t("priceDiffers", { price: listed.price_cents === null ? price("noPrice").toLowerCase() : formatCents(listed.price_cents) }) : t("newOffer")}</span>}
          <button
            type="button"
            aria-pressed={item.save_to_price}
            onClick={() => setValue(`${base}.save_to_price`, !item.save_to_price, { shouldDirty: true })}
            className="flex min-h-11 items-center gap-2 rounded-md text-left font-semibold underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:no-underline"
          >
            {item.save_to_price && <Check className="size-5 shrink-0" aria-hidden />}
            {item.save_to_price ? (isNew ? t("willSave", { kind: kinds(item.kind) }) : t(differs ? "willUpdate" : "willSaveOffer")) : isNew ? t("saveToPrice") : t(differs ? "updatePrice" : "saveOffer")}
          </button>
        </div>
      )}
      {showTax && !byChildren && tax(`${base}.taxable`)}
      <details className="group" open={children.fields.length > 0 || undefined}>
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
          {t("details")}
        </summary>
        <div className="grid gap-3 pt-1">
          <Field id={`items-${index}-description`} label={price("description")}>
            <Textarea id={`items-${index}-description`} {...register(`${base}.description`)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {!bought && text(`${base}.cost`, price("cost"), { inputMode: "decimal" })}
            {text(`${base}.unit`, price("unit"))}
          </div>
          <div className="grid gap-2">
            <p className="text-sm font-medium">{t("children")}</p>
            <p className="text-sm text-muted-foreground">{t("childHint")}</p>
            {children.fields.map((child, k) => (
              <div key={child.key} className="grid gap-2 border-l-2 pl-3">
                <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                  {text(`${base}.children.${k}.name`, t("childName"))}
                  <Button type="button" variant="ghost" size="icon" aria-label={`${common("clear")}: ${t("childName")} ${k + 1}`} onClick={() => children.remove(k)}>
                    <X aria-hidden />
                  </Button>
                </div>
                <div className="grid grid-cols-[4.5rem_1fr] gap-3">
                  {text(`${base}.children.${k}.quantity`, t("quantity"), { inputMode: "decimal" })}
                  {text(`${base}.children.${k}.price`, t("price"), { inputMode: "decimal" })}
                </div>
                {showTax && tax(`${base}.children.${k}.taxable`)}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => children.append({ id: null, name: "", quantity: "1", price: "", taxable: item.taxable })}>
              <Plus aria-hidden />
              {t("addChild")}
            </Button>
          </div>
        </div>
      </details>
      {byChildren && (
        <p className="flex justify-between font-semibold tabular-nums">
          <span>{t("lineTotal")}</span>
          {formatCents(lineTotal(line))}
        </p>
      )}
    </li>
  );
}
