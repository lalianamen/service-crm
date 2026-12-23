"use client";

import { startTransition, useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveLead } from "@/server/lead-actions";

export function LeadForm({ requestId }: { requestId: string }) {
  const t = useTranslations();
  const [state, action] = useActionState(saveLead, {});
  return (
    <form
      data-guard
      // a refusal must not empty the form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => action(form));
      }}
      className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-2 md:p-5"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <Field id="name" label={t("jobs.customerName")}><Input id="name" name="name" maxLength={200} autoComplete="off" /></Field>
      <Field id="phone" label={t("customerForm.phone")}><Input id="phone" name="phone" type="tel" maxLength={50} autoComplete="off" /></Field>
      <Field id="email" label={t("customerForm.email")}><Input id="email" name="email" type="email" autoComplete="off" /></Field>
      <Field id="address" label={t("leads.address")}><Input id="address" name="address" maxLength={300} autoComplete="off" /></Field>
      <Field id="note" label={t("leads.note")} className="md:col-span-2"><Textarea id="note" name="note" maxLength={10000} /></Field>
      <Field id="source" label={t("customers.source")} hint={t("customerForm.sourceHint")}><Input id="source" name="source" maxLength={100} /></Field>
      <div className="grid gap-3 md:col-span-2">
        {state.error && <FormMessage state={state} />}
        <SubmitButton size="lg" className="justify-self-start">{t("common.save")}</SubmitButton>
      </div>
    </form>
  );
}
