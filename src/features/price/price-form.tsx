"use client";

import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { centsToInput, formatCents, margins, parseCents } from "@/domain/money";
import { isBought } from "@/domain/blocks";
import type { ItemKind } from "@/schemas/job";
import type { Offer } from "@/server/price";
import { savePriceItem } from "@/server/price-actions";

type Item = {
  id: string; category_id: string | null; name: string; description: string; code: string; unit: string;
  price_cents: number | null; cost_cents: number | null; taxable: boolean; favorite: boolean; suppliers: Offer[];
};

export function PriceForm({ kind, item, categories, suppliers, requestId }: {
  kind: ItemKind;
  item: Item | null;
  categories: { id: string; name: string }[];
  suppliers: string[];
  requestId: string;
}) {
  const t = useTranslations("price");
  const common = useTranslations("common");
  const errors = useTranslations("fieldErrors");
  const [state, action] = useActionState(savePriceItem, {});
  // Controlled, so that nothing typed is lost when the server refuses.
  const [form, setForm] = useState({
    name: item?.name ?? "", description: item?.description ?? "", category_id: item?.category_id ?? "", new_category: "",
    code: item?.code ?? "", unit: item?.unit ?? "", price: centsToInput(item?.price_cents ?? null), cost: centsToInput(item?.cost_cents ?? null),
  });
  const [offers, setOffers] = useState(() => (item?.suppliers ?? []).map((o) => ({ key: o.supplier, name: o.supplier, cost: centsToInput(o.cost_cents), date: o.priced_at })));
  const setOffer = (key: string, change: { name?: string; cost?: string }) =>
    setOffers(offers.map((o) => (o.key === key ? { ...o, ...change, ...(change.cost !== undefined && { date: "" }) } : o)));
  const typed = offers.filter((o) => o.name.trim() || o.cost.trim());
  const known = offers.flatMap((o) => (o.name.trim() && typeof parseCents(o.cost) === "number" ? [parseCents(o.cost) as number] : []));
  const lowest = known.length ? Math.min(...known) : null;
  const format = useFormatter();
  const bind = (name: keyof typeof form) => ({
    id: name,
    name,
    value: form[name],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }),
  });
  const price = parseCents(form.price);
  const cost = lowest ?? parseCents(form.cost);
  const { markup, margin } = margins(price ?? 0, cost ?? 0);
  const percent = (value: number) => value.toFixed(0);
  const money = (value: typeof price) => (value === undefined ? errors("bad_money") : undefined);
  const check = "flex min-h-11 items-center gap-3";
  return (
    <form action={action}>
      <input type="hidden" name="id" value={item?.id ?? ""} />
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="kind" value={kind} />
      <Panel>
        <div className="grid grid-cols-2 gap-4">
          <Field id="name" label={t("name")} hint={t("nameHint")} className="col-span-2">
            <Input {...bind("name")} required maxLength={300} autoComplete="off" />
          </Field>
          <Field id="price" label={t("price")} error={money(price)}>
            <Input {...bind("price")} inputMode="decimal" autoComplete="off" />
          </Field>
          {lowest === null ? (
            <Field id="cost" label={t("cost")} hint={t("costHint")} error={money(cost)}>
              <Input {...bind("cost")} inputMode="decimal" autoComplete="off" />
            </Field>
          ) : (
            <p className="grid content-start gap-1.5">
              <span className="text-sm leading-none font-medium">{t("cost")}</span>
              <span className="grid h-11 content-center font-semibold tabular-nums">{formatCents(lowest)}</span>
              <span className="text-sm text-muted-foreground">{t("lowestHint")}</span>
              <input type="hidden" name="cost" value={form.cost} />
            </p>
          )}
          {price && cost && markup !== null && margin !== null ? (
            <p className="col-span-2 text-sm text-muted-foreground">
              {t("markup", { value: percent(markup) })}, {t("margin", { value: percent(margin) }).toLowerCase()}
            </p>
          ) : null}
          <input type="hidden" name="suppliers" value={JSON.stringify(typed.map(({ name, cost }) => ({ name, cost })))} />
          {isBought(kind) && (
            <fieldset className="col-span-2 grid gap-3 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{t("offers")}</legend>
              {offers.length === 0 && <p className="text-sm text-muted-foreground">{t("offersHint")}</p>}
              {offers.map((o, n) => {
                const cents = parseCents(o.cost);
                return (
                  <div key={o.key} className="grid grid-cols-[1fr_6.5rem_auto] items-start gap-2">
                    <Input aria-label={`${t("supplier")} ${n + 1}`} placeholder={t("supplier")} list="suppliers" autoComplete="off" maxLength={100} required={o.cost.trim() !== ""} value={o.name} onChange={(e) => setOffer(o.key, { name: e.target.value })} />
                    <Input aria-label={`${t("buyPrice")} ${n + 1}`} placeholder={t("buyPrice")} inputMode="decimal" autoComplete="off" required={o.name.trim() !== ""} aria-invalid={cents === undefined || undefined} value={o.cost} onChange={(e) => setOffer(o.key, { cost: e.target.value })} />
                    <Button type="button" variant="ghost" size="icon" aria-label={`${common("delete")}: ${o.name || t("supplier")}`} onClick={() => setOffers(offers.filter((x) => x.key !== o.key))}>
                      <X aria-hidden />
                    </Button>
                    {(o.date || (cents === lowest && known.length > 1)) && (
                      <p className="col-span-3 -mt-1 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                        {cents === lowest && known.length > 1 && <span className="font-semibold text-primary">{t("lowest")}</span>}
                        {o.date && <span>{t("pricedAt", { date: format.dateTime(new Date(o.date), { dateStyle: "medium" }) })}</span>}
                      </p>
                    )}
                  </div>
                );
              })}
              <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setOffers([...offers, { key: crypto.randomUUID(), name: "", cost: "", date: "" }])}>
                <Plus aria-hidden />
                {t("addOffer")}
              </Button>
              <datalist id="suppliers">{suppliers.map((x) => <option key={x} value={x} />)}</datalist>
            </fieldset>
          )}
          <Field id="category_id" label={t("category")} className="col-span-2 sm:col-span-1">
            <NativeSelect {...bind("category_id")} className="w-full">
              <Option value="">{t("noCategory")}</Option>
              {categories.map((c) => <Option key={c.id} value={c.id}>{c.name}</Option>)}
            </NativeSelect>
          </Field>
          <Field id="new_category" label={t("newCategory")} hint={t("newCategoryHint")} className="col-span-2 sm:col-span-1">
            <Input {...bind("new_category")} maxLength={100} autoComplete="off" />
          </Field>
          <Field id="code" label={t("code")}>
            <Input {...bind("code")} maxLength={100} autoComplete="off" />
          </Field>
          <Field id="unit" label={t(kind === "warranty" ? "term" : "unit")}>
            <Input {...bind("unit")} maxLength={30} placeholder={t(kind === "warranty" ? "termHint" : "unitHint")} autoComplete="off" />
          </Field>
          <Field id="description" label={t("description")} className="col-span-2">
            <Textarea {...bind("description")} maxLength={5000} />
          </Field>
          <div className="col-span-2">
            <label className={check}>
              <input type="checkbox" name="favorite" defaultChecked={item?.favorite} className="size-5 accent-primary" />
              {t("favorite")}
            </label>
            <label className={check}>
              <input type="checkbox" name="taxable" defaultChecked={item?.taxable} className="size-5 accent-primary" />
              {t("taxable")}
            </label>
          </div>
        </div>
      </Panel>
      <div className="mt-4 grid gap-3">
        <FormMessage state={state} />
        <SubmitButton size="lg" className="md:justify-self-start">{common("save")}</SubmitButton>
      </div>
    </form>
  );
}
