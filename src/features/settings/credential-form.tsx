"use client";

import { startTransition, useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { centsToInput } from "@/domain/money";
import { CancelLink } from "@/features/shell/back-link";
import { credentialFields, type CredentialField, type CredentialKind } from "@/schemas/credential";
import { saveCredential } from "@/server/credential-actions";
import type { Credential } from "@/server/credentials";

/** Ready names in English: they may be printed for a customer. Any other can be typed. */
const names: Partial<Record<CredentialKind, string[]>> = {
  license: ["Contractor License"],
  insurance: ["General Liability", "Workers\u2019 Compensation", "Commercial Auto", "Umbrella"],
  certificate: ["EPA 608"],
};
const classes: Partial<Record<CredentialKind, string[]>> = { license: ["C-20", "C-10", "C-36", "B"], certificate: ["Type I", "Type II", "Type III", "Universal"] };

export function CredentialForm({ kind, owner, requestId, credential }: {
  kind: CredentialKind;
  /** For a new one: whose it is. */
  owner?: string;
  requestId?: string;
  credential?: Credential;
}) {
  const t = useTranslations("credentials");
  const [state, action, pending] = useActionState(saveCredential.bind(null, credential?.id ?? null), {});
  const label = (name: CredentialField) =>
    name === "class" ? t(kind === "certificate" ? "type" : "class") : name === "provider" ? t(kind === "insurance" ? "insurer" : "issuedBy")
      : name === "amount_cents" ? t(kind === "insurance" ? "limit" : "sum") : name === "starts_on" ? t(kind === "insurance" ? "starts" : "issued") : t(({ name: "name", paper_number: "number", expires_on: "expires" } as const)[name]);
  const input = (name: CredentialField) => {
    if (name === "starts_on" || name === "expires_on") return <Input id={name} name={name} type="date" defaultValue={credential?.[name] ?? ""} />;
    if (name === "amount_cents") return <Input id={name} name={name} inputMode="decimal" defaultValue={centsToInput(credential?.amount_cents ?? null)} />;
    const ready = (name === "name" ? names : name === "class" ? classes : {})[kind];
    const first = kind === "certificate" && name === "name" ? "EPA 608" : "";
    return (
      <>
        <Input id={name} name={name} maxLength={name === "name" || name === "provider" ? 200 : 100} autoComplete="off" list={ready && `${name}-ready`} defaultValue={credential ? credential[name] : first} />
        {ready && <datalist id={`${name}-ready`}>{ready.map((x) => <option key={x} value={x} />)}</datalist>}
      </>
    );
  };
  return (
    <form
      data-guard
      // a refusal must not empty the form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => action(form));
      }}
      className="grid gap-4 md:grid-cols-2"
    >
      {!credential && <><input type="hidden" name="requestId" value={requestId} /><input type="hidden" name="owner" value={owner} /><input type="hidden" name="kind" value={kind} /></>}
      {credentialFields[kind].map((name) => (
        <Field key={name} id={name} label={label(name)} hint={name === "expires_on" ? t(kind === "certificate" ? "epaHint" : "expiresHint") : name === "name" && kind !== "certificate" ? t("nameHint") : undefined}>
          {input(name)}
        </Field>
      ))}
      <Field id="note" label={t("note")} hint={t("noteHint")} className="md:col-span-2"><Textarea id="note" name="note" maxLength={2000} defaultValue={credential?.note} /></Field>
      {kind !== "certificate" && (
        <label className="flex min-h-11 items-center gap-3 md:col-span-2">
          <input type="checkbox" name="show_customer" defaultChecked={credential ? credential.show_customer : kind === "license"} className="size-5 shrink-0 accent-primary" />
          <span>{t("show")}<span className="block text-sm text-muted-foreground">{t("showHint")}</span></span>
        </label>
      )}
      <div className="grid gap-3 md:col-span-2">
        {!pending && <FormMessage state={state} />}
        <div className="flex gap-2">
          <SubmitButton size="lg" disabled={pending}>{t("save")}</SubmitButton>
          <CancelLink>{t("cancel")}</CancelLink>
        </div>
      </div>
    </form>
  );
}
