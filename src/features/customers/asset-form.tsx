"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { saveAsset } from "@/server/customer-actions";
import type { Customer } from "@/server/customers";

const fields = ["name", "model", "year", "serial", "plate", "note"] as const;

export function AssetForm({ customer, asset }: { customer: string; asset?: Customer["assets"][number] }) {
  const t = useTranslations();
  const [state, action] = useActionState(saveAsset, {});
  return (
    <form action={action} className="grid grid-cols-2 gap-3 pt-2">
      <input type="hidden" name="id" value={asset?.id ?? ""} />
      <input type="hidden" name="customer" value={customer} />
      {fields.map((name) => {
        const id = `asset-${asset?.id ?? "new"}-${name}`;
        const wide = name === "name" || name === "note";
        return (
          <Field key={name} id={id} label={t(`assets.${name}`)} className={wide ? "col-span-2" : undefined}>
            <Input
              id={id}
              name={name}
              required={name === "name"}
              defaultValue={asset?.[name] ?? ""}
              inputMode={name === "year" ? "numeric" : undefined}
              pattern={name === "year" ? "(19|20)[0-9]{2}" : undefined}
              placeholder={name === "name" ? t("assets.nameHint") : undefined}
              autoComplete="off"
            />
          </Field>
        );
      })}
      <div className="col-span-2 grid gap-3">
        <FormMessage state={state} />
        <SubmitButton variant="secondary" className="justify-self-start">{t("common.save")}</SubmitButton>
      </div>
    </form>
  );
}
