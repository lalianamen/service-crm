"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { industries } from "@/presets";
import { createCompany } from "@/server/company-actions";

/** requestId comes from the server page, so a double tap cannot create two companies. */
export function NewCompanyForm({ requestId }: { requestId: string }) {
  const t = useTranslations();
  const [state, action] = useActionState(createCompany, {});
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState<string>("hvac");
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="requestId" value={requestId} />
      <Field id="company-name" label={t("welcome.name")}>
        <Input id="company-name" name="name" required maxLength={200} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="company-industry" label={t("welcome.industry")}>
        <NativeSelect id="company-industry" name="industry" className="w-full" value={industry} onChange={(e) => setIndustry(e.target.value)}>
          {industries.map((i) => (
            <NativeSelectOption key={i} value={i}>
              {t(`industries.${i}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <FormMessage state={state} />
      <SubmitButton size="lg">{t("welcome.create")}</SubmitButton>
    </form>
  );
}
