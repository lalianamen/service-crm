"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { centsToInput, margins, parseCents } from "@/domain/money";
import type { ItemKind } from "@/schemas/job";
import { savePriceItem } from "@/server/price-actions";

type Item = {
  id: string; category_id: string | null; name: string; description: string; code: string; unit: string;
  price_cents: number | null; cost_cents: number | null; taxable: boolean; favorite: boolean;
};

export function PriceForm({ kind, item, categories, requestId }: {
  kind: ItemKind;
  item: Item | null;
  categories: { id: string; name: string }[];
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
  const bind = (name: keyof typeof form) => ({
    id: name,
    name,
    value: form[name],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }),
  });
  const price = parseCents(form.price);
  const cost = parseCents(form.cost);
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
          <Field id="cost" label={t("cost")} hint={t("costHint")} error={money(cost)}>
            <Input {...bind("cost")} inputMode="decimal" autoComplete="off" />
          </Field>
          {price && cost && markup !== null && margin !== null ? (
            <p className="col-span-2 text-sm text-muted-foreground">
              {t("markup", { value: percent(markup) })}, {t("margin", { value: percent(margin) }).toLowerCase()}
            </p>
          ) : null}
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
          <Field id="unit" label={t("unit")}>
            <Input {...bind("unit")} maxLength={30} placeholder={t("unitHint")} autoComplete="off" />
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
