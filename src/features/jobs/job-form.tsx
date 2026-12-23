"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown } from "lucide-react";
import { useFieldArray, useForm, useWatch, type FieldPath } from "react-hook-form";
import { AddressCredit } from "@/components/address-credit";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { centsToInput, formatCents } from "@/domain/money";
import { StreetField } from "@/features/customers/street-field";
import { itemKinds, jobSchema, type ItemInput, type ItemKind, type JobData, type JobInput } from "@/schemas/job";
import { paymentMethods } from "@/schemas/document";
import type { Duplicate } from "@/server/customer-actions";
import { customerPlaces, saveJob, type AssetOption, type Place } from "@/server/job-actions";
import { saveEstimate } from "@/server/estimate-actions";
import type { Listed, PriceSuggestion } from "@/server/price";
import type { JobWords } from "@/server/jobs";
import type { AssistantDraft } from "@/server/assistant-actions";
import type { ErrorCode } from "@/server/result";
import type { Template } from "@/server/templates";
import type en from "../../../messages/en.json";
import { ChosenCustomer, CustomerSearch } from "./customer-picker";
import { AssistantPanel } from "./assistant-panel";
import { ClashWarning, durationsWith } from "@/features/schedule/clash-warning";
import { checkTime } from "@/server/schedule-actions";
import type { Clash } from "@/server/schedule";
import { readDraft, writeDraft } from "./draft";
import { ItemRow } from "./item-row";
import { ItemSearch } from "./item-search";
import { readTotals } from "./read-form";

export type JobFormProps = {
  job: { id: string; updatedAt: string } | null;
  /** A job that is finished already: asks when it was finished instead of when to come. */
  done: boolean;
  requestId: string;
  initial: JobInput;
  customerName: string;
  /** Prices in the price list now, for the lines the job starts with. */
  listed: Listed;
  people: { id: string; name: string }[];
  addressSearch: boolean;
  /** The key of the assistant is set. */
  assistant: boolean;
  templates: Template[];
  words: JobWords;
  /** Number of the job this visit returns to under warranty. */
  callbackNumber?: number;
  /** Where an unsaved new job is kept on this device; null when there is nothing to keep. */
  draftKey: string | null;
  /** The form makes an estimate instead of a job; `optionId` null adds an option. */
  estimate?: { id: string | null; optionId: string | null; updatedAt: string | null };
};

const newItem = (kind: ItemKind, item: Partial<ItemInput> & { name: string }): ItemInput => ({
  id: null, kind, description: "", quantity: "1", unit: "", price: "", cost: "", supplier: "", taxable: false,
  price_item_id: null, save_to_price: false, children: [], ...item,
});

const listedItem = (kind: ItemKind, item: PriceSuggestion) => newItem(kind, {
  name: item.name, description: item.description, unit: item.unit, price: centsToInput(item.price_cents),
  cost: centsToInput(item.cost_cents), supplier: item.suppliers[0]?.supplier ?? "", taxable: item.taxable, price_item_id: item.id,
});

export function JobForm({ job, done, requestId: firstRequestId, initial, customerName, listed, people, addressSearch, assistant, templates, words, callbackNumber, draftKey, estimate }: JobFormProps) {
  const t = useTranslations();
  const router = useRouter();
  const [requestId, setRequestId] = useState(firstRequestId);
  const [name, setName] = useState(customerName);
  const [prices, setPrices] = useState(listed);
  const [places, setPlaces] = useState<Place[]>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [duplicates, setDuplicates] = useState<Duplicate[]>([]);
  const [error, setError] = useState<ErrorCode>();
  const [leaving, setLeaving] = useState(false);
  const [restored, setRestored] = useState(false);
  const form = useForm<JobInput, unknown, JobData>({ resolver: zodResolver(jobSchema), defaultValues: initial });
  const { register, control, setValue, getValues, formState } = form;
  const items = useFieldArray({ control, name: "items", keyName: "key" });
  const customerId = useWatch({ control, name: "customer_id" });
  const newCustomer = useWatch({ control, name: "new_customer" });
  const place = useWatch({ control, name: "place" });
  const mode = useWatch({ control, name: "work_mode" });
  const [assetId, newAsset] = useWatch({ control, name: ["asset_id", "new_asset"] });
  const hasCustomer = Boolean(customerId || newCustomer);
  const [watchedItems, discount, discountType, taxRate] = useWatch({ control, name: ["items", "discount", "discount_type", "tax_rate"] });
  const totals = readTotals({ items: watchedItems, discount, discount_type: discountType, tax_rate: taxRate });
  const showTax = taxRate.trim() !== "" && taxRate.trim() !== "0";
  // a choice made before the page's code is ready would be lost
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);
  const busy = formState.isSubmitting || leaving;
  const failed = formState.isSubmitted && !formState.isValid;

  // The draft: read once, then kept up to date with every change.
  const state = useRef({ requestId, name, saved: false });
  useEffect(() => {
    state.current = { ...state.current, requestId, name };
  }, [requestId, name]);
  useEffect(() => {
    if (!draftKey) return;
    const draft = readDraft(draftKey);
    if (draft) {
      form.reset(draft.data, { keepDefaultValues: true });
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the storage of the device is readable only here
      setRequestId(draft.requestId);
      setName(draft.customerName);
      setRestored(true);
    }
    let timer: ReturnType<typeof setTimeout>;
    const write = () => {
      if (!state.current.saved) writeDraft(draftKey, { requestId: state.current.requestId, customerName: state.current.name, data: form.getValues() });
    };
    const watching = form.subscribe({
      formState: { values: true },
      callback: () => {
        clearTimeout(timer);
        timer = setTimeout(write, 400);
      },
    });
    return () => {
      clearTimeout(timer);
      watching();
    };
  }, [draftKey, form]);
  const startOver = () => {
    if (draftKey) writeDraft(draftKey, null);
    // a full load: a new request id and nothing left of the old form
    state.current.saved = true;
    window.location.reload();
  };

  // Two visits at one time are allowed, but not unnoticed.
  const [scheduled, minutes, assignees] = useWatch({ control, name: ["scheduled", "minutes", "assignees"] });
  const [clashes, setClashes] = useState<Clash[]>([]);
  const chosenPeople = assignees.join();
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const found = scheduled && !estimate ? await checkTime({ id: job?.id ?? null, start: scheduled, minutes: minutes ?? "", people: chosenPeople ? chosenPeople.split(",") : [] }).catch(() => []) : [];
      if (current) setClashes(found);
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [scheduled, minutes, chosenPeople, job?.id, estimate]);

  // Places of the chosen customer. A homeowner's only address is filled in; an office never is.
  const arriving = useRef<Promise<void>>(undefined);
  useEffect(() => {
    if (!customerId) return;
    let stale = false;
    arriving.current = customerPlaces(customerId)
      .then((found) => {
        if (stale) return;
        setPlaces(found.places);
        setAssets(found.assets);
        const sites = found.places.filter((p) => !p.is_office);
        if (found.type === "homeowner" && sites.length === 1 && !job && !estimate?.id && !getValues("place.street")) fillPlace(sites[0]);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only another customer brings other places
  }, [customerId]);
  function fillPlace({ street, unit, city, state: region, zip, note }: Place) {
    setValue("place", { street, unit, city, state: region, zip, note }, { shouldDirty: true, shouldValidate: formState.isSubmitted });
  }

  const choose = (customer: { id: string; name: string } | null) => {
    setPlaces([]);
    setAssets([]);
    setValue("asset_id", null);
    setValue("new_asset", null);
    setDuplicates([]);
    // the address belonged to the previous customer
    if (customerId && customerId !== customer?.id) setValue("place", { street: "", unit: "", city: "", state: "CA", zip: "", note: "" });
    setName(customer?.name ?? "");
    setValue("new_customer", null);
    setValue("customer_id", customer?.id ?? null, { shouldDirty: true, shouldValidate: formState.isSubmitted });
  };

  const save = (ignoreDuplicates: boolean) =>
    form.handleSubmit(async () => {
      setError(undefined);
      setDuplicates([]);
      try {
        // on a slow connection the address may still be on its way
        await arriving.current;
        const data = getValues();
        const result = estimate
          ? await saveEstimate({ ...estimate, requestId, ignoreDuplicates, data })
          : await saveJob({ id: job?.id ?? null, requestId, updatedAt: job?.updatedAt ?? null, ignoreDuplicates, data });
        if (result.status === "saved") {
          state.current.saved = true;
          if (draftKey) writeDraft(draftKey, null);
          setLeaving(true);
          router.push(`/${estimate ? "estimates" : "jobs"}/${result.id}`);
        } else if (result.status === "duplicates") setDuplicates(result.duplicates);
        else setError(result.error);
      } catch {
        // No connection: everything stays in the form, and the request id makes a retry safe.
        setError("unknown");
      }
    });

  const message = (field: FieldPath<JobInput>) => {
    const code = form.getFieldState(field, formState).error?.message;
    return code ? t(`fieldErrors.${code as keyof typeof en.fieldErrors}`) : undefined;
  };
  const input = (field: FieldPath<JobInput>, label: string, { hint, className, ...props }: ComponentProps<"input"> & { hint?: string } = {}) => {
    const id = field.replaceAll(".", "-");
    const problem = message(field);
    return (
      <Field id={id} label={label} hint={hint} error={problem} className={className}>
        <Input
          id={id}
          autoComplete="off"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-error` : undefined}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          {...props}
          {...register(field)}
        />
      </Field>
    );
  };

  const add = (item: ItemInput) => {
    const index = getValues("items").length;
    items.append(item, { shouldFocus: false });
    // the next thing to type is the price, when it is not known
    if (!item.price) setTimeout(() => form.setFocus(`items.${index}.price`));
  };
  const addListed = (kind: ItemKind, item: PriceSuggestion) => {
    setPrices((all) => ({ ...all, [item.id]: item }));
    add(listedItem(kind, item));
  };
  /** The draft of the assistant goes into the form next to what is there already; saving is up to the person. */
  const addDraft = (draft: AssistantDraft) => {
    setPrices((all) => ({ ...all, ...Object.fromEntries(draft.items.flatMap(({ listed: x }) => (x ? [[x.id, x]] : []))) }));
    items.append(
      draft.items.map(({ kind, listed: x, name, description, quantity }) => ({
        ...(x ? listedItem(kind, x) : newItem(kind, { name, description })),
        quantity: String(quantity ?? 1),
      })),
      { shouldFocus: false },
    );
    if (!getValues("title")) setValue("title", draft.title, { shouldDirty: true });
    const field = estimate ? "estimate.message" : "summary";
    setValue(field, [getValues(field), draft.summary].filter(Boolean).join("\n"), { shouldDirty: true });
  };
  const sameplace = (p: Place) => p.street === place.street && p.unit === place.unit && p.zip === place.zip;

  return (
    <form onSubmit={save(false)} noValidate className="grid gap-4">
      {restored && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary p-4 text-secondary-foreground">
          {t("jobs.draft")}
          <Button type="button" variant="outline" size="sm" className="text-foreground" onClick={startOver}>{t("jobs.startOver")}</Button>
        </div>
      )}

      {callbackNumber && <p className="rounded-xl bg-secondary p-4 text-secondary-foreground">{t("jobs.callbackNote", { number: callbackNumber })}</p>}

      <Panel title={t("jobs.customer")}>
        {customerId ? (
          <ChosenCustomer id={customerId} name={name} onChange={() => choose(null)} />
        ) : newCustomer ? (
          <div className="grid gap-4">
            <ChosenCustomer id={null} name="" onChange={() => choose(null)} />
            <div className="grid grid-cols-2 gap-1 rounded-lg border p-1" role="radiogroup" aria-label={t("customers.type")}>
              {(["homeowner", "business"] as const).map((type) => (
                <label key={type} className="grid min-h-11 cursor-pointer place-items-center rounded-md px-2 text-center has-checked:bg-secondary has-checked:font-semibold has-checked:text-secondary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
                  <input type="radio" value={type} className="sr-only" {...register("new_customer.type")} />
                  {t(`customers.${type}`)}
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {input("new_customer.name", t("jobs.customerName"))}
              {input("new_customer.phone", t("jobs.customerPhone"), { type: "tel", inputMode: "tel" })}
            </div>
            {message("customer_id") && <p role="alert" className="text-sm text-destructive">{message("customer_id")}</p>}
          </div>
        ) : (
          <CustomerSearch
            error={message("customer_id")}
            onChoose={choose}
            onNew={(typed) => {
              const phone = /^[\d\s()+.-]{7,}$/.test(typed);
              setValue("new_customer", { name: phone ? "" : typed, phone: phone ? typed : "", type: "homeowner" }, { shouldDirty: true });
            }}
          />
        )}
        {duplicates.length > 0 && (
          <div role="alert" className="mt-4 grid justify-items-start gap-2 rounded-lg bg-warning p-4 text-warning-foreground">
            <p className="font-semibold">{t("jobs.dupTitle")}</p>
            {duplicates.map((d) => (
              <Button key={d.id} type="button" variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal text-foreground" onClick={() => choose({ id: d.id, name: d.display_name })}>
                {t("jobs.dupChoose", { name: d.display_name })}
              </Button>
            ))}
            <Button type="button" variant="outline" className="text-foreground" disabled={busy} onClick={save(true)}>{t("jobs.dupNew")}</Button>
          </div>
        )}
      </Panel>

      {hasCustomer && !estimate && (
        <Panel title={t("assets.one")}>
          <div className="grid gap-4">
            <Field id="asset" label={t("assets.choose")} hint={t("assets.hint")}>
              <NativeSelect
                id="asset"
                className="w-full"
                value={newAsset ? "new" : (assetId ?? "")}
                onChange={(e) => {
                  const value = e.target.value;
                  setValue("new_asset", value === "new" ? { name: "", model: "", serial: "", year: "", plate: "" } : null, { shouldDirty: true });
                  setValue("asset_id", value && value !== "new" ? value : null, { shouldDirty: true });
                }}
              >
                <Option value="">{t("assets.none")}</Option>
                {assets.map((a) => <Option key={a.id} value={a.id}>{[a.name, a.model].filter(Boolean).join(", ")}</Option>)}
                <Option value="new">{t("assets.new")}</Option>
              </NativeSelect>
            </Field>
            {newAsset && (
              <div className="grid grid-cols-2 gap-3">
                {input("new_asset.name", t("assets.name"), { className: "col-span-2", placeholder: t("assets.nameHint") })}
                {input("new_asset.model", t("assets.model"))}
                {input("new_asset.year", t("assets.year"), { inputMode: "numeric" })}
                {input("new_asset.serial", t("assets.serial"))}
                {input("new_asset.plate", t("assets.plate"))}
              </div>
            )}
          </div>
        </Panel>
      )}

      {mode === "field" && (
        <Panel title={t("jobs.place")}>
          <p className="mb-3 text-sm text-muted-foreground">{t("jobs.placeHint")}</p>
          {places.length > 0 && (
            <ul className="mb-4 divide-y overflow-hidden rounded-lg border">
              {places.map((p, i) => (
                <li key={i}>
                  <button
                    type="button"
                    aria-pressed={sameplace(p)}
                    onClick={() => fillPlace(p)}
                    className="min-h-12 w-full px-3 py-2 text-left break-words outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 aria-pressed:bg-secondary aria-pressed:font-semibold"
                  >
                    {[p.street, p.unit, p.city].filter(Boolean).join(", ")}
                    {p.is_office && <span className="block text-sm font-normal text-muted-foreground">{t("jobs.officeOnly")}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-6 gap-3">
            {addressSearch ? (
              <StreetField
                id="place-street"
                label={t("customerForm.street")}
                error={message("place.street")}
                field={register("place.street")}
                onPick={({ street, city, state: region, zip }) => setValue("place", { ...getValues("place"), street, city, state: region, zip }, { shouldDirty: true, shouldValidate: formState.isSubmitted })}
                onZip={(found, zip) => {
                  if (getValues("place.zip") === found.zip) setValue("place.zip", zip, { shouldDirty: true });
                }}
              />
            ) : (
              input("place.street", t("customerForm.street"), { className: "col-span-6" })
            )}
            {place.street && (
              <>
                {input("place.unit", t("customerForm.unit"), { className: "col-span-6 sm:col-span-2" })}
                {input("place.city", t("customerForm.city"), { className: "col-span-6 sm:col-span-4" })}
                {input("place.state", t("customerForm.state"), { className: "col-span-2" })}
                {input("place.zip", t("customerForm.zip"), { className: "col-span-4", inputMode: "numeric" })}
                {input("place.note", t("customerForm.note"), { className: "col-span-6", placeholder: t("customerForm.noteHint") })}
              </>
            )}
          </div>
          {addressSearch && <AddressCredit />}
        </Panel>
      )}

      {assistant && ready && <AssistantPanel planned={Boolean(estimate)} onAdd={addDraft} />}

      {templates.length > 0 && (
        <Field id="template" label={t("templates.use")}>
          <NativeSelect
            id="template"
            className="w-full"
            value=""
            disabled={!ready}
            onChange={(e) => {
              const chosen = templates.find((x) => x.id === e.target.value);
              if (chosen) items.append(structuredClone(chosen.items), { shouldFocus: false });
            }}
          >
            <Option value="">{t("templates.choose")}</Option>
            {templates.map((x) => <Option key={x.id} value={x.id}>{x.name}</Option>)}
          </NativeSelect>
        </Field>
      )}

      {itemKinds.map((kind) => (
        <Panel key={kind} title={t(`kinds.${kind}`)}>
          <div role="group" aria-label={t(`kinds.${kind}`)} className="grid gap-3">
            {items.fields.some((f) => f.kind === kind) && (
              <ul className="grid gap-3">
                {items.fields.map((field, i) =>
                  field.kind === kind && (
                    <ItemRow
                      key={field.key}
                      form={form}
                      index={i}
                      listed={field.price_item_id ? prices[field.price_item_id] : undefined}
                      showTax={showTax}
                      onRemove={() => items.remove(i)}
                    />
                  ),
                )}
              </ul>
            )}
            <ItemSearch kind={kind} onPick={(item) => addListed(kind, item)} onType={(typed) => add(newItem(kind, { name: typed }))} />
          </div>
        </Panel>
      ))}

      <datalist id="suppliers">{words.suppliers.map((x) => <option key={x} value={x} />)}</datalist>

      {estimate ? (
        <Panel title={t("estimates.forCustomer")}>
          <div className="grid gap-4 sm:grid-cols-2">
            {input("estimate.option_name", t("estimates.optionName"), { hint: t("estimates.optionHint") })}
            {input("estimate.valid_until", t("estimates.validUntil"), { type: "date" })}
            <Field id="message" label={t("estimates.message")} hint={t("estimates.messageHint")} className="sm:col-span-2">
              <Textarea id="message" {...register("estimate.message")} />
            </Field>
          </div>
        </Panel>
      ) : (
      <Panel title={t("jobs.when")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {done
            ? input("completed", t("jobs.completed"), { type: "datetime-local" })
            : (
              <>
                {input("scheduled", t("jobs.scheduled"), { type: "datetime-local", hint: t("common.optional") })}
                <Field id="minutes" label={t("schedule.duration")}>
                  <NativeSelect id="minutes" className="w-full" {...register("minutes")}>
                    <Option value="">{t("schedule.notSaid")}</Option>
                    {durationsWith(minutes).map((m) => <Option key={m} value={m}>{t("schedule.minutes", { hours: Math.floor(m / 60), minutes: m % 60 })}</Option>)}
                  </NativeSelect>
                </Field>
                <ClashWarning clashes={clashes} className="sm:col-span-2" />
              </>
            )}
          {done && !job && (
            <Field id="paid" label={t("payments.atOnce")} hint={t("payments.atOnceHint")}>
              <NativeSelect id="paid" className="w-full" {...register("paid")}>
                <Option value="">{t("payments.notYet")}</Option>
                {paymentMethods.map((m) => <Option key={m} value={m}>{t(`payments.methods.${m}`)}</Option>)}
              </NativeSelect>
            </Field>
          )}
          {people.length > 1 && (
            <fieldset>
              <legend className="mb-1 text-sm font-medium">{t("jobs.assignees")}</legend>
              {people.map((person) => (
                <label key={person.id} className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" value={person.id} className="size-5 accent-primary" {...register("assignees")} />
                  <span className="min-w-0 break-words">{person.name}</span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
      </Panel>
      )}

      <details className="group rounded-xl border bg-card" open={job !== null || Boolean(estimate?.id) || (failed && Boolean(formState.errors.discount || formState.errors.tax_rate)) || undefined}>
        <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:px-5">
          {t("jobs.more")}
          <ChevronDown className="ml-auto size-5 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid grid-cols-2 gap-4 p-4 pt-2 md:p-5 md:pt-2">
          {input("title", t("jobs.titleField"), { className: "col-span-2", hint: t("jobs.titleHint") })}
          <Field id="note" label={t("jobs.note")} hint={t("jobs.noteHint")} className="col-span-2">
            <Textarea id="note" {...register("note")} />
          </Field>
          {!estimate && (
            <>
          <Field id="summary" label={t("jobs.summary")} hint={t("jobs.summaryHint")} className="col-span-2">
            <Textarea id="summary" {...register("summary")} />
          </Field>
          {input("job_type", t("jobs.type"), { list: "job-types", placeholder: t("jobs.typeHint") })}
          {input("source", t("customers.source"), { list: "job-sources" })}
          {input("tags", t("jobs.tags"), { className: "col-span-2", hint: [t("jobs.tagsHint"), words.tags.slice(0, 8).join(", ")].filter(Boolean).join(" ") })}
          <datalist id="job-types">{words.types.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="job-sources">{words.sources.map((x) => <option key={x} value={x} />)}</datalist>
            </>
          )}
          {input("discount", t("jobs.discount"), { inputMode: "decimal" })}
          <Field id="discount_type" label={t("jobs.discountType")}>
            <NativeSelect id="discount_type" className="w-full" {...register("discount_type")}>
              <Option value="amount">{t("jobs.amount")}</Option>
              <Option value="percent">{t("jobs.percent")}</Option>
            </NativeSelect>
          </Field>
          {input("tax_rate", t("jobs.taxRate"), { inputMode: "decimal" })}
          {!estimate && <Field id="work_mode" label={t("jobs.workMode")}>
            <NativeSelect id="work_mode" className="w-full" {...register("work_mode")}>
              <Option value="field">{t("workModes.field")}</Option>
              <Option value="shop">{t("workModes.shop")}</Option>
            </NativeSelect>
          </Field>}
        </div>
      </details>

      <Panel>
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 tabular-nums" aria-live="polite">
          {(totals.discount > 0 || totals.tax > 0) && (
            <>
              <dt className="text-muted-foreground">{t("jobs.subtotal")}</dt>
              <dd className="text-right">{formatCents(totals.subtotal)}</dd>
            </>
          )}
          {totals.discount > 0 && (
            <>
              <dt className="text-muted-foreground">{t("jobs.discount")}</dt>
              <dd className="text-right">−{formatCents(totals.discount)}</dd>
            </>
          )}
          {totals.tax > 0 && (
            <>
              <dt className="text-muted-foreground">{t("jobs.tax")}</dt>
              <dd className="text-right">{formatCents(totals.tax)}</dd>
            </>
          )}
          <dt className="text-lg font-semibold">{t("jobs.total")}</dt>
          <dd className="text-right text-lg font-semibold">{formatCents(totals.total)}</dd>
        </dl>
      </Panel>

      {error && <FormMessage state={{ error }} />}
      {failed && <p role="alert" className="text-destructive">{t("customerForm.fixErrors")}</p>}
      <div className="flex gap-3">
        <Button type="submit" size="lg" disabled={busy} className="flex-1 md:flex-none">{busy ? t("common.saving") : t("common.save")}</Button>
        <Button type="button" variant="outline" size="lg" onClick={() => router.back()}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
