"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { formatCents, parseCents } from "@/domain/money";
import { paymentMethods, type PaymentMethod } from "@/schemas/document";
import { savePayment, saveRefund } from "@/server/invoice-actions";

/** Takes money in, or gives it back from one payment. The request id makes a second press harmless. */
export function PaymentForm({ job, requestId, amount, today, refund, depositLimit = null }: {
  job: string;
  requestId: string;
  /** Suggested sum, the way it is typed. */
  amount: string;
  today: string;
  /** In cents; a larger deposit brings up a reminder. */
  depositLimit?: number | null;
  refund?: { of: string; method: PaymentMethod };
}) {
  const t = useTranslations("payments");
  const warn = useTranslations("warnings");
  const [state, action] = useActionState(refund ? saveRefund : savePayment, {});
  const [method, setMethod] = useState<PaymentMethod>(refund?.method ?? "check");
  const [sum, setSum] = useState(amount);
  const [deposit, setDeposit] = useState(false);
  const id = (name: string) => `${refund?.of ?? "new"}-${name}`;
  return (
    <form action={action} className="grid grid-cols-2 gap-3 pt-2">
      <input type="hidden" name="job" value={job} />
      <input type="hidden" name="requestId" value={requestId} />
      {refund && <input type="hidden" name="refund_of" value={refund.of} />}
      <Field id={id("amount")} label={t("amount")}><Input id={id("amount")} name="amount" inputMode="decimal" required value={sum} onChange={(e) => setSum(e.target.value)} autoComplete="off" /></Field>
      <Field id={id("paid_on")} label={t("date")}><Input id={id("paid_on")} name="paid_on" type="date" required defaultValue={today} /></Field>
      <Field id={id("method")} label={t("method")}>
        <NativeSelect id={id("method")} name="method" className="w-full" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {paymentMethods.map((m) => <Option key={m} value={m}>{t(`methods.${m}`)}</Option>)}
        </NativeSelect>
      </Field>
      {!refund && (
        <Field id={id("kind")} label={t("kind")}>
          <NativeSelect id={id("kind")} name="kind" className="w-full" value={deposit ? "deposit" : "payment"} onChange={(e) => setDeposit(e.target.value === "deposit")}>
            <Option value="payment">{t("kinds.payment")}</Option>
            <Option value="deposit">{t("kinds.deposit")}</Option>
          </NativeSelect>
        </Field>
      )}
      {method === "check" && <Field id={id("check")} label={t("checkNumber")}><Input id={id("check")} name="check_number" maxLength={30} autoComplete="off" /></Field>}
      <Field id={id("note")} label={t("note")} className="col-span-2" hint={t("noteHint")}><Input id={id("note")} name="note" maxLength={1000} autoComplete="off" /></Field>
      <div className="col-span-2 grid gap-2">
        {deposit && depositLimit !== null && (parseCents(sum) ?? 0) > depositLimit && (
          <p role="status" className="rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground">
            {warn("deposit", { sum: formatCents(depositLimit) })}{" "}
            <a href="https://www.cslb.ca.gov/Consumers/Hire_A_Contractor/Home_Improvement_Contracts/What_Is_A_Contract.aspx" target="_blank" rel="noreferrer" className="underline underline-offset-4">{warn("source")}</a>
          </p>
        )}
        {state.error && <FormMessage state={state} />}
        <SubmitButton>{refund ? t("saveRefund") : t("save")}</SubmitButton>
      </div>
    </form>
  );
}
