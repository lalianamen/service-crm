"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { updateInvoice } from "@/server/invoice-actions";

export function InvoiceForm({ invoice }: {
  invoice: { id: string; invoice_date: string; due_date: string; message: string };
}) {
  const t = useTranslations();
  const [state, action] = useActionState(updateInvoice, {});
  return (
    <form action={action} className="grid grid-cols-2 gap-3">
      <input type="hidden" name="id" value={invoice.id} />
      <Field id="invoice_date" label={t("invoices.date")}><Input id="invoice_date" name="invoice_date" type="date" required defaultValue={invoice.invoice_date} /></Field>
      <Field id="due_date" label={t("invoices.due")}><Input id="due_date" name="due_date" type="date" required defaultValue={invoice.due_date} /></Field>
      <Field id="message" label={t("estimates.message")} className="col-span-2"><Textarea id="message" name="message" maxLength={5000} defaultValue={invoice.message} /></Field>
      <div className="col-span-2 grid gap-2">
        <FormMessage state={state} />
        <SubmitButton variant="outline">{t("common.save")}</SubmitButton>
      </div>
    </form>
  );
}
