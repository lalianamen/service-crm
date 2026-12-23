"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Plus, X } from "lucide-react";
import { useFieldArray, useForm, useWatch, type FieldPath } from "react-hook-form";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { customerSchema, type CustomerData, type CustomerInput } from "@/schemas/customer";
import { saveCustomer, type Duplicate } from "@/server/customer-actions";
import type { FoundAddress } from "@/lib/address";
import type { ErrorCode } from "@/server/result";
import type en from "../../../messages/en.json";
import { PayerField } from "./payer-field";
import { StreetField } from "./street-field";

const emptyContact = (type: "phone" | "email") => ({ id: null, type, label: "", value: "", is_primary: false });
const emptyAddress = { id: null, street: "", unit: "", city: "", state: "CA", zip: "", note: "", is_office: false };

export const emptyCustomer: CustomerInput = {
  first_name: "",
  last_name: "",
  company_name: "",
  display_name: "",
  type: "homeowner",
  source: "",
  payment_terms_days: "",
  do_not_service: false,
  sms_consent: false,
  email_consent: false,
  bills_to_customer_id: null,
  contacts: [emptyContact("phone"), emptyContact("email")],
  addresses: [emptyAddress],
};

export function CustomerForm({ id, requestId, initial, payer, sources, addressSearch }: {
  id: string | null;
  requestId: string;
  initial: CustomerInput;
  payer: { id: string; display_name: string } | null;
  sources: string[];
  addressSearch: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [duplicates, setDuplicates] = useState<Duplicate[]>([]);
  const [error, setError] = useState<ErrorCode>();
  const [leaving, setLeaving] = useState(false);
  const form = useForm<CustomerInput, unknown, CustomerData>({
    resolver: zodResolver(customerSchema),
    defaultValues: initial,
  });
  const { register, control, setValue, getValues, formState } = form;
  const contacts = useFieldArray({ control, name: "contacts", keyName: "key" });
  const addresses = useFieldArray({ control, name: "addresses", keyName: "key" });
  const business = useWatch({ control, name: "type" }) === "business";
  const busy = formState.isSubmitting || leaving;

  const save = (ignoreDuplicates: boolean) =>
    form.handleSubmit(async () => {
      setError(undefined);
      setDuplicates([]);
      try {
        const result = await saveCustomer({ id, requestId, ignoreDuplicates, data: getValues() });
        if (result.status === "saved") {
          setLeaving(true);
          router.push(`/customers/${result.id}`);
        } else if (result.status === "duplicates") setDuplicates(result.duplicates);
        else setError(result.error);
      } catch {
        // No connection: everything typed stays in the form, and the request id makes a retry safe.
        setError("unknown");
      }
    });

  const message = (name: FieldPath<CustomerInput>) => {
    const code = form.getFieldState(name, formState).error?.message;
    return code ? t(`fieldErrors.${code as keyof typeof en.fieldErrors}`) : undefined;
  };
  const input = (
    name: FieldPath<CustomerInput>,
    label: string,
    { hint, className, ...props }: ComponentProps<"input"> & { hint?: string } = {},
  ) => {
    const inputId = name.replaceAll(".", "-");
    const problem = message(name);
    return (
      <Field id={inputId} label={label} hint={hint} error={problem} className={className}>
        <Input
          id={inputId}
          autoComplete="off"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${inputId}-error` : undefined}
          {...props}
          {...register(name)}
        />
      </Field>
    );
  };
  const check = (name: "do_not_service" | "sms_consent" | "email_consent") => (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="size-5 accent-primary" {...register(name)} />
      {t(`customerForm.${name}`)}
    </label>
  );
  const setPrimary = (index: number) => {
    const all = getValues("contacts");
    all.forEach((c, i) => {
      if (c.type === all[index].type) setValue(`contacts.${i}.is_primary`, i === index, { shouldDirty: true });
    });
  };
  const fillAddress = (index: number, { street, city, state, zip }: FoundAddress) => {
    for (const [name, value] of Object.entries({ street, city, state, zip }) as [keyof FoundAddress & "street", string][])
      setValue(`addresses.${index}.${name}`, value, { shouldDirty: true, shouldValidate: formState.isSubmitted });
  };
  const setOffice = (index: number) =>
    getValues("addresses").forEach((a, i) => {
      if (i !== index && a.is_office) setValue(`addresses.${i}.is_office`, false, { shouldDirty: true });
    });
  /** The first address of a business is its office, unless something is typed there already. */
  const typeChanged = () => {
    const all = getValues("addresses");
    if (all.length === 1 && !all[0].street) setValue("addresses.0.is_office", getValues("type") === "business");
  };
  const countOf = (type: string) => contacts.fields.filter((c) => c.type === type).length;
  const failed = formState.isSubmitted && !formState.isValid;

  return (
    <form onSubmit={save(false)} noValidate className="grid gap-4">
      <Panel title={t("customerForm.who")}>
        <p className="mb-3 text-sm text-muted-foreground">{t("customerForm.minimum")}</p>
        <fieldset className="mb-4 grid grid-cols-2 gap-1 rounded-lg border p-1">
          <legend className="sr-only">{t("customers.type")}</legend>
          {(["homeowner", "business"] as const).map((type) => (
            <label
              key={type}
              className="grid min-h-11 cursor-pointer place-items-center rounded-md px-2 text-center has-checked:bg-secondary has-checked:font-semibold has-checked:text-secondary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input type="radio" value={type} className="sr-only" {...register("type", { onChange: typeChanged })} />
              {t(`customers.${type}`)}
            </label>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-4">
          {input("first_name", t("customerForm.first_name"))}
          {input("last_name", t("customerForm.last_name"))}
          {input("company_name", t("customerForm.company_name"), { className: "col-span-2" })}
        </div>
      </Panel>

      <Panel title={t("customerForm.contacts")}>
        <ul className="grid gap-4">
          {contacts.fields.map((contact, i) => {
            const label = t(`customerForm.${contact.type}`);
            return (
              <li key={contact.key} className="grid gap-2">
                <div className="flex items-start gap-2">
                  {input(`contacts.${i}.value`, label, {
                    className: "min-w-0 flex-[3]",
                    type: contact.type === "phone" ? "tel" : "email",
                    inputMode: contact.type === "phone" ? "tel" : "email",
                  })}
                  {input(`contacts.${i}.label`, t("customerForm.label"), {
                    className: "min-w-0 flex-[2]",
                  })}
                  {contacts.fields.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" className="mt-5" aria-label={`${t("customerForm.remove")}: ${label} ${i + 1}`} onClick={() => contacts.remove(i)}>
                      <X aria-hidden />
                    </Button>
                  )}
                </div>
                {countOf(contact.type) > 1 && (
                  <label className="flex min-h-9 items-center gap-3 text-sm">
                    <input type="checkbox" className="size-5 accent-primary" {...register(`contacts.${i}.is_primary`, { onChange: () => setPrimary(i) })} />
                    {t("customerForm.primary")}
                  </label>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => contacts.append(emptyContact("phone"))}>
            <Plus aria-hidden />
            {t("customerForm.addPhone")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => contacts.append(emptyContact("email"))}>
            <Plus aria-hidden />
            {t("customerForm.addEmail")}
          </Button>
        </div>
      </Panel>

      <Panel title={t("customerForm.addresses")}>
        {business && <p className="mb-3 text-sm text-muted-foreground">{t("customerForm.officeHint")}</p>}
        <ul className="grid gap-6">
          {addresses.fields.map((address, i) => (
            <li key={address.key} className="grid grid-cols-6 gap-3">
              {addressSearch ? (
                <StreetField
                  id={`addresses-${i}-street`}
                  label={t("customerForm.street")}
                  error={message(`addresses.${i}.street`)}
                  field={register(`addresses.${i}.street`)}
                  onPick={(found) => fillAddress(i, found)}
                  onZip={(found, zip) => {
                    // not over a ZIP the person has typed meanwhile
                    if (getValues(`addresses.${i}.zip`) === found.zip) setValue(`addresses.${i}.zip`, zip, { shouldDirty: true });
                  }}
                />
              ) : (
                input(`addresses.${i}.street`, t("customerForm.street"), { className: "col-span-6 sm:col-span-4" })
              )}
              {input(`addresses.${i}.unit`, t("customerForm.unit"), { className: "col-span-6 sm:col-span-2" })}
              {input(`addresses.${i}.city`, t("customerForm.city"), { className: "col-span-6 sm:col-span-3" })}
              {input(`addresses.${i}.state`, t("customerForm.state"), { className: "col-span-2 sm:col-span-1" })}
              {input(`addresses.${i}.zip`, t("customerForm.zip"), { className: "col-span-4 sm:col-span-2", inputMode: "numeric" })}
              {input(`addresses.${i}.note`, t("customerForm.note"), { className: "col-span-6", placeholder: t("customerForm.noteHint") })}
              <div className="col-span-6 flex flex-wrap items-center justify-between gap-x-4">
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="size-5 accent-primary" {...register(`addresses.${i}.is_office`, { onChange: () => setOffice(i) })} />
                  {t("customerForm.is_office")}
                </label>
                <Button type="button" variant="ghost" size="sm" onClick={() => addresses.remove(i)} aria-label={`${t("customerForm.remove")}: ${t("customers.address")} ${i + 1}`}>
                  <X aria-hidden />
                  {t("customerForm.remove")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => addresses.append(emptyAddress)}>
          <Plus aria-hidden />
          {t("customerForm.addAddress")}
        </Button>
        {addressSearch && (
          <p className="mt-3 text-xs text-muted-foreground">
            {t("addressSearch.credit")}{" "}
            <a href="https://www.geoapify.com/" target="_blank" className="underline underline-offset-2">Powered by Geoapify</a>,{" "}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" className="underline underline-offset-2">© OpenStreetMap contributors</a>
          </p>
        )}
      </Panel>

      <details className="group rounded-xl border bg-card" open={id !== null}>
        <summary className="flex min-h-12 cursor-pointer items-center px-4 text-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:px-5">
          {t("customerForm.more")}
          <ChevronDown className="ml-auto size-5 text-muted-foreground group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-4 p-4 pt-2 md:grid-cols-2 md:p-5 md:pt-2">
          {input("display_name", t("customerForm.display_name"), { hint: t("customerForm.displayHint") })}
          {input("source", t("customerForm.source"), { list: "sources", placeholder: t("customerForm.sourceHint") })}
          <datalist id="sources">
            {sources.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {input("payment_terms_days", t("customerForm.payment_terms_days"), { inputMode: "numeric" })}
          <PayerField customerId={id} initial={payer} onChange={(value) => setValue("bills_to_customer_id", value, { shouldDirty: true })} />
          <div>
            {check("sms_consent")}
            {check("email_consent")}
            {check("do_not_service")}
          </div>
        </div>
      </details>

      {duplicates.length > 0 && (
        <div role="alert" className="grid gap-3 rounded-xl bg-warning p-4 text-warning-foreground">
          <div>
            <p className="font-semibold">{t("customerForm.dupTitle")}</p>
            <p>{t("customerForm.dupHint")}</p>
          </div>
          <ul className="grid gap-1">
            {duplicates.map((d) => (
              <li key={d.id}>
                <Link href={`/customers/${d.id}`} target="_blank" className="font-semibold underline underline-offset-4">
                  {d.display_name}
                </Link>
                , {t(`customerForm.dup_${d.reason as Duplicate["reason"] & "phone"}`, { value: d.matched })}
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" className="justify-self-start text-foreground" disabled={busy} onClick={save(true)}>
            {t("customerForm.dupSave")}
          </Button>
        </div>
      )}
      {error && <FormMessage state={{ error }} />}
      {failed && <p role="alert" className="text-destructive">{t("customerForm.fixErrors")}</p>}
      <div className="flex gap-3">
        <Button type="submit" size="lg" disabled={busy} className="flex-1 md:flex-none">
          {busy ? t("common.saving") : t("common.save")}
        </Button>
        <Button type="button" variant="outline" size="lg" onClick={() => router.back()}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}
