"use server";

import { revalidatePath } from "next/cache";
import { sql } from "kysely";
import { z } from "zod";
import { calculate, lineTotal } from "@/domain/money";
import { fromLocalInput } from "@/lib/time";
import { jobListSchema, jobQueryString, jobSchema, pickedSchema, statusSchema, type JobInput } from "@/schemas/job";
import { MANAGERS, requireCompany } from "./context";
import type { Duplicate } from "./customer-actions";
import type { CustomerRow } from "./customers";
import { errorCode, type ErrorCode, type FormState } from "./result";

export type SaveJobResult =
  | { status: "saved"; id: string }
  | { status: "duplicates"; duplicates: Duplicate[] }
  | { status: "error"; error: ErrorCode };

export async function saveJob(input: {
  id: string | null;
  requestId: string;
  updatedAt: string | null;
  ignoreDuplicates: boolean;
  data: JobInput;
}): Promise<SaveJobResult> {
  const { db, company } = await requireCompany(MANAGERS);
  const meta = z
    .object({ id: z.uuid().nullable(), requestId: z.uuid(), updatedAt: z.iso.datetime().nullable(), ignoreDuplicates: z.boolean() })
    .safeParse(input);
  const parsed = jobSchema.safeParse(input.data);
  if (!meta.success || !parsed.success) return { status: "error", error: "invalid" };
  const { id, requestId, updatedAt, ignoreDuplicates } = meta.data;
  const job = parsed.data;

  const items = job.items.map(({ price, cost, children, ...item }) => {
    const lines = children.map(({ price: childPrice, ...child }) => ({ ...child, kind: item.kind, price_cents: childPrice ?? 0 }));
    const line = { ...item, price_cents: price ?? 0, children: lines };
    // The price of a line with priced sub-lines is their sum, so that the price list gets the real one.
    return lines.some((c) => c.price_cents > 0)
      ? { ...line, quantity: 1, price_cents: lineTotal(line), cost_cents: cost }
      : { ...line, cost_cents: cost };
  });
  const totals = calculate(items, { type: job.discount_type, value: job.discount_value }, job.tax_rate);
  if (items.some((i) => i.price_cents > 1_000_000_000)) return { status: "error", error: "invalid" };
  const time = (local: string) => (local ? fromLocalInput(local, company.timezone) : null);
  const { place } = job;

  try {
    const result = await db(async (q): Promise<SaveJobResult> => {
      if (!id) {
        const again = await q.selectFrom("jobs").select("id").where("company_id", "=", company.id).where("request_id", "=", requestId).executeTakeFirst();
        if (again) return { status: "saved", id: again.id };
      }
      let customerId = job.customer_id;
      if (!customerId && job.new_customer) {
        const { name, phone, type } = job.new_customer;
        const [first, ...rest] = name.split(/\s+/);
        const customer = JSON.stringify({
          type,
          ...(type === "business" ? { company_name: name } : { first_name: first, last_name: rest.join(" ") }),
          contacts: phone ? [{ type: "phone", value: phone, is_primary: true }] : [],
        });
        if (!ignoreDuplicates) {
          const { rows } = await sql<Duplicate>`select * from find_customer_duplicates(${company.id}, null, ${customer})`.execute(q);
          if (rows.length) return { status: "duplicates", duplicates: rows };
        }
        const { rows } = await sql<{ id: string }>`select save_customer(${company.id}, null, ${requestId}, ${customer}) as id`.execute(q);
        customerId = rows[0].id;
      }
      const data = JSON.stringify({
        customer_id: customerId,
        updated_at: updatedAt,
        title: job.title || items[0]?.name || "",
        work_mode: job.work_mode,
        // a state alone, filled in by the form, is not a place
        ...(job.work_mode === "field" && place.street ? { ...place, address_note: place.note, note: undefined } : {}),
        note: job.note,
        scheduled_start: time(job.scheduled),
        completed_at: time(job.completed),
        discount_type: job.discount_type,
        discount_value: job.discount_value,
        tax_rate: job.tax_rate,
        subtotal_cents: totals.subtotal,
        discount_cents: totals.discount,
        tax_cents: totals.tax,
        total_cents: totals.total,
        assignees: job.assignees,
        items,
      });
      const { rows } = await sql<{ id: string }>`select save_job(${company.id}, ${id}, ${requestId}, ${data}) as id`.execute(q);
      const saved = rows[0].id;
      let assetId = job.asset_id;
      if (job.new_asset)
        assetId = (
          await q.insertInto("customer_assets").values({ ...job.new_asset, company_id: company.id, customer_id: customerId! }).returning("id").executeTakeFirstOrThrow()
        ).id;
      else if (assetId) {
        // of this customer only: the form may still hold one of the customer chosen before
        const own = await q.selectFrom("customer_assets").select("id").where("company_id", "=", company.id).where("customer_id", "=", customerId!).where("id", "=", assetId).executeTakeFirst();
        assetId = own?.id ?? null;
      }
      const more = { source: job.source, job_type: job.job_type, tags: job.tags, asset_id: assetId, callback_of: job.callback_of };
      const now = await q.selectFrom("jobs").select(["source", "job_type", "tags", "asset_id", "callback_of"]).where("id", "=", saved).executeTakeFirstOrThrow();
      if (JSON.stringify(more) !== JSON.stringify(now)) await q.updateTable("jobs").set(more).where("company_id", "=", company.id).where("id", "=", saved).execute();
      return { status: "saved", id: saved };
    });
    if (result.status === "saved") revalidatePath("/", "layout");
    return result;
  } catch (error) {
    return { status: "error", error: errorCode(error) };
  }
}

/** A thing was taken from the supplier, or put back on the list. */
export async function setPicked(form: FormData) {
  const { db } = await requireCompany();
  const { job, id, picked } = pickedSchema.parse(Object.fromEntries(form));
  await db((q) => sql`select set_item_picked(${id}, ${picked === "true"})`.execute(q));
  revalidatePath(`/jobs/${job}/pick-list`);
}

/** Steps of a job. The person given the job may press them too; the database checks it. */
export async function setJobStatus(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany();
  const input = statusSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { id, step, at } = input.data;
  const when = at ? fromLocalInput(at, company.timezone) : new Date().toISOString();
  try {
    await db((q) => sql`select set_job_status(${id}, ${step === "back" ? null : step}, ${when})`.execute(q));
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/", "layout");
  return {};
}

export async function setJobDeleted(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  const deleted_at = form.get("deleted") === "true" ? new Date().toISOString() : null;
  await db((q) => q.updateTable("jobs").set({ deleted_at }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/", "layout");
}

export type CustomerOption = { id: string; name: string; phone: string | null; address: string | null; do_not_service: boolean };

export async function searchCustomers(query: string): Promise<CustomerOption[]> {
  const { db, company } = await requireCompany(MANAGERS);
  const text = z.string().max(200).parse(query);
  const { rows } = await db((q) => sql<CustomerRow>`select * from list_customers(${company.id}, p_query => ${text}, p_limit => 6)`.execute(q));
  return rows.map(({ id, display_name, phone, address, do_not_service }) => ({ id, name: display_name, phone, address, do_not_service }));
}

export type AssetOption = { id: string; name: string; model: string };
export type Place = { street: string; unit: string; city: string; state: string; zip: string; note: string; is_office: boolean };

/** Places to choose from for a job: addresses of the customer, then places of their earlier jobs. */
export async function customerPlaces(customerId: string): Promise<{ type: "homeowner" | "business"; places: Place[]; assets: AssetOption[] }> {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(customerId);
  return db(async (q) => {
    const customer = await q.selectFrom("customers").select("type").where("company_id", "=", company.id).where("id", "=", id).executeTakeFirstOrThrow();
    const saved = await q
      .selectFrom("addresses")
      .select(["street", "unit", "city", "state", "zip", "note", "is_office"])
      .where("company_id", "=", company.id)
      .where("customer_id", "=", id)
      .where("deleted_at", "is", null)
      .orderBy("is_office")
      .orderBy("created_at")
      .limit(20)
      .execute();
    const earlier = await q
      .selectFrom("jobs")
      .select(["street", "unit", "city", "state", "zip", "address_note as note"])
      .where("company_id", "=", company.id)
      .where("customer_id", "=", id)
      .where("deleted_at", "is", null)
      .where("street", "<>", "")
      .orderBy("number", "desc")
      .limit(30)
      .execute();
    const places = new Map<string, Place>();
    for (const place of [...saved, ...earlier.map((e) => ({ ...e, is_office: false }))]) {
      const key = `${place.street}|${place.unit}|${place.zip}`.toLowerCase();
      if (!places.has(key)) places.set(key, place);
    }
    const assets = await q
      .selectFrom("customer_assets")
      .select(["id", "name", "model"])
      .where("company_id", "=", company.id)
      .where("customer_id", "=", id)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      .execute();
    return { type: customer.type, places: [...places.values()].slice(0, 12), assets };
  });
}

const viewSchema = z.object({ name: z.string().trim().min(1).max(60), query: z.string().max(1000) });
export async function saveView(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = viewSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  // only filters this page knows
  const query = jobQueryString(jobListSchema.parse(Object.fromEntries(new URLSearchParams(input.data.query))));
  await db((q) => q.insertInto("saved_views").values({ name: input.data.name, query, company_id: company.id }).execute());
  revalidatePath("/jobs");
  return { ok: true };
}
export async function deleteView(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  await db((q) => q.deleteFrom("saved_views").where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/jobs");
}

export async function cancelJob(form: FormData) {
  form.set("step", "canceled");
  const result = await setJobStatus({}, form);
  if (result.error) throw new Error(result.error);
}
