"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { setIssuer } from "@/server/block-actions";

export type Issuers = { id: string; name: string }[];

/** Applies at once: the document next to it is drawn again with the other logo and contacts. */
export function IssuerSelect({ of, id, issuer, issuers, canAdd }: { of: "estimates" | "invoices"; id: string; issuer: string; issuers: Issuers; canAdd: boolean }) {
  const t = useTranslations();
  return (
    <form action={setIssuer} className="grid gap-2 rounded-xl border bg-card p-4">
      <input type="hidden" name="of" value={of} />
      <input type="hidden" name="id" value={id} />
      <label htmlFor="issuer_id" className="font-semibold">{t("invoices.issuer")}</label>
      <NativeSelect key={issuer} id="issuer_id" name="issuer_id" className="w-full" defaultValue={issuer} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {issuers.map((i) => <Option key={i.id} value={i.id}>{i.name}</Option>)}
      </NativeSelect>
      <p className="text-sm text-muted-foreground">{t("invoices.issuerHint")}</p>
      {canAdd && <Link href="/settings/companies" className="inline-flex min-h-11 items-center justify-self-start text-primary underline underline-offset-4">{t("nav.addCompany")}</Link>}
    </form>
  );
}
