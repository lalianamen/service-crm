"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { addIssuer } from "@/server/company-actions";

/** Only the name: the logo and the contacts are on the page that opens next. */
export function NewIssuerForm({ requestId }: { requestId: string }) {
  const t = useTranslations();
  const [state, action] = useActionState(addIssuer, {});
  const [name, setName] = useState("");
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="requestId" value={requestId} />
      <Field id="issuer-name" label={t("welcome.name")} hint={t("settings.newIssuerHint")}>
        <Input id="issuer-name" name="name" required maxLength={200} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton size="lg">{t("nav.addCompany")}</SubmitButton>
    </form>
  );
}
