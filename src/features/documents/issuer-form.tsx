"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { setEstimateIssuer } from "@/server/estimate-actions";
import { updateInvoice } from "@/server/invoice-actions";

type Issuers = { id: string; name: string }[];

function IssuerField({ issuers, value, locked }: { issuers: Issuers; value: string; locked: boolean }) {
  const t = useTranslations("invoices");
  return (
    <Field id="issuer_id" label={t("issuer")} hint={locked ? t("issuerLocked") : t("issuerHint")}>
      {locked && <input type="hidden" name="issuer_id" value={value} />}
      <NativeSelect id="issuer_id" name="issuer_id" className="w-full" defaultValue={value} disabled={locked}>
        {issuers.map((i) => <Option key={i.id} value={i.id}>{i.name}</Option>)}
      </NativeSelect>
    </Field>
  );
}

export function InvoiceForm({ invoice, issuers }: {
  invoice: { id: string; issuer_id: string; status: string; invoice_date: string; due_date: string; message: string };
  issuers: Issuers;
}) {
  const t = useTranslations();
  const [state, action] = useActionState(updateInvoice, {});
  return (
    <form action={action} className="grid grid-cols-2 gap-3">
      <input type="hidden" name="id" value={invoice.id} />
      <div className="col-span-2"><IssuerField issuers={issuers} value={invoice.issuer_id} locked={invoice.status !== "draft"} /></div>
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

export function EstimateIssuerForm({ id, issuer, issuers, locked }: { id: string; issuer: string; issuers: Issuers; locked: boolean }) {
  const t = useTranslations("common");
  const [state, action] = useActionState(setEstimateIssuer, {});
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <IssuerField issuers={issuers} value={issuer} locked={locked} />
      <FormMessage state={state} />
      {!locked && <SubmitButton variant="outline">{t("save")}</SubmitButton>}
    </form>
  );
}
