"use client";

import Link from "next/link";
import { startTransition, useActionState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { centsToInput } from "@/domain/money";
import type { Selectable } from "kysely";
import type { Companies } from "@/lib/database.types";
import { industries } from "@/presets";
import { updateCompany } from "@/server/company-actions";

type TextField =
  | "name" | "legal_name" | "street" | "unit" | "city" | "state" | "zip" | "phone" | "email" | "website"
  | "default_tax_rate";

export function CompanyForm({ company }: { company: Selectable<Companies> }) {
  const t = useTranslations();
  // a company over the base of another one: only what stands in documents
  const own = !company.base_id;
  const [state, action, pending] = useActionState(updateCompany.bind(null, company.id), {});
  // Submitted by hand, because a form action resets the fields and would lose edits after an error.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  };
  const input = (name: TextField, props: React.ComponentProps<"input"> & { hint?: string } = {}) => {
    const { hint, className, ...rest } = props;
    return (
      <Field id={name} label={t(`settings.${name}`)} hint={hint} className={className}>
        <Input id={name} name={name} defaultValue={company[name] ?? ""} {...rest} />
      </Field>
    );
  };
  return (
    <form data-guard onSubmit={submit} className="grid gap-4">
      <Panel className="grid gap-4 md:grid-cols-2">
        {input("name", { required: true, maxLength: 200 })}
        {input("legal_name")}
        {own && <>
        <Field id="industry" label={t("settings.industry")}>
          <NativeSelect id="industry" name="industry" className="w-full" defaultValue={company.industry}>
            {industries.map((i) => (
              <NativeSelectOption key={i} value={i}>
                {t(`industries.${i}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field id="work_mode" label={t("settings.work_mode")} hint={t("settings.workModeHint")}>
          <NativeSelect id="work_mode" name="work_mode" className="w-full" defaultValue={company.work_mode}>
            {(["field", "shop"] as const).map((m) => (
              <NativeSelectOption key={m} value={m}>
                {t(`workModes.${m}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        </>}
      </Panel>
      <Panel title={t("settings.contacts")}>
        <div className="grid grid-cols-6 gap-4">
          {input("street", { className: "col-span-6 md:col-span-4", autoComplete: "street-address" })}
          {input("unit", { className: "col-span-6 md:col-span-2" })}
          {input("city", { className: "col-span-6 md:col-span-3" })}
          {input("state", { className: "col-span-2 md:col-span-1" })}
          {input("zip", { className: "col-span-4 md:col-span-2", inputMode: "numeric" })}
          {input("phone", { className: "col-span-6 md:col-span-2", type: "tel" })}
          {input("email", { className: "col-span-6 md:col-span-2", type: "email" })}
          {input("website", { className: "col-span-6 md:col-span-2" })}
        </div>
      </Panel>
      <Panel title={t("settings.documents")}>
        <div className="grid gap-4 md:grid-cols-2">
          <p className="content-center md:col-span-2">
            <Link href="/settings/licenses" className="underline underline-offset-4">{t("credentials.title")}</Link>
            <span className="block text-sm text-muted-foreground">{t("settings.licenseHint")}</span>
          </p>
          {own && input("default_tax_rate", { inputMode: "decimal", pattern: "\\d{1,3}([.,]\\d{1,3})?" })}
          {own && <Field id="warn_limit_cents" label={t("settings.warnLimit")} hint={t("settings.warnLimitHint")}>
            <Input id="warn_limit_cents" name="warn_limit_cents" inputMode="decimal" defaultValue={centsToInput(company.warn_limit_cents)} />
          </Field>}
          {(["thank_you_text", "terms_text"] as const).map((name) => (
            <Field key={name} id={name} label={t(`settings.${name}`)}>
              <Textarea id={name} name={name} rows={3} defaultValue={company[name] ?? ""} />
            </Field>
          ))}
        </div>
      </Panel>
      {!pending && <FormMessage state={state} />}
      <Button type="submit" size="lg" disabled={pending} className="md:justify-self-start">
        {pending ? t("common.saving") : t("common.save")}
      </Button>
    </form>
  );
}
