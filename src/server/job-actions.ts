"use server";

import { revalidatePath } from "next/cache";
import { sql } from "kysely";
import { z } from "zod";
import { active, readShows, storeShows } from "@/domain/blocks";
import { calculate } from "@/domain/money";
import { shift } from "@/domain/schedule";
import { fromLocalInput } from "@/lib/time";
import { jobListSchema, jobQueryString, jobSchema, pickedSchema, statusSchema, type JobInput } from "@/schemas/job";
import { MANAGERS, requireCompany } from "./context";
import { ensureInvoice } from "./invoices";
import { convertLead, customerOf, linesOf } from "./job-parts";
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

  const [option] = job.options;
  const items = linesOf(option);
  const counted = active(items, option.off);
  const totals = calculate(counted, { type: option.discount_type, value: option.discount_value }, option.tax_rate);
  if (items.some((i) => i.price_cents > 1_000_000_000)) return { status: "error", error: "invalid" };
  const time = (local: string) => (local ? fromLocalInput(local, company.timezone) : null);
  const { place } = job;

  try {
    const result = await db(async (q): Promise<SaveJobResult> => {
      if (!id) {
        const again = await q.selectFrom("jobs").select("id").where("company_id", "=", company.id).where("request_id", "=", requestId).executeTakeFirst();
        if (again) return { status: "saved", id: again.id };
      }
      const customer = await customerOf(q, company.id, requestId, job, ignoreDuplicates);
      if (typeof customer !== "string") return { status: "duplicates", duplicates: customer };
      const customerId = customer;
      const data = JSON.stringify({
        customer_id: customerId,
        updated_at: updatedAt,
        title: job.title || counted[0]?.name || "",
        work_mode: job.work_mode,
        // a state alone, filled in by the form, is not a place
        ...(job.work_mode === "field" && place.street ? { ...place, address_note: place.note, note: undefined } : {}),
        note: job.note,
        scheduled_start: time(job.scheduled),
        scheduled_end: job.scheduled && Number(job.minutes) ? time(shift(job.scheduled, Number(job.minutes))) : null,
        completed_at: time(job.completed),
        discount_type: option.discount_type,
        discount_value: option.discount_value,
        tax_rate: option.tax_rate,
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
          await q.insertInto("customer_assets").values({ ...job.new_asset, company_id: company.id, customer_id: customerId }).returning("id").executeTakeFirstOrThrow()
        ).id;
      else if (assetId) {
        // of this customer only: the form may still hold one of the customer chosen before
        const own = await q.selectFrom("customer_assets").select("id").where("company_id", "=", company.id).where("customer_id", "=", customerId).where("id", "=", assetId).executeTakeFirst();
        assetId = own?.id ?? null;
      }
      const more = {
        summary: job.summary, source: job.source, job_type: job.job_type, tags: job.tags, asset_id: assetId, callback_of: job.callback_of,
        blocks_off: option.off as string[], block_show: JSON.stringify(storeShows(job.show)),
      };
      const now = await q.selectFrom("jobs").select(["summary", "source", "job_type", "tags", "asset_id", "callback_of", "blocks_off", sql<string>`block_show::text`.as("block_show")]).where("id", "=", saved).executeTakeFirstOrThrow();
      if (JSON.stringify(more) !== JSON.stringify({ ...now, block_show: JSON.stringify(storeShows(readShows(JSON.parse(now.block_show)))) })) await q.updateTable("jobs").set(more).where("company_id", "=", company.id).where("id", "=", saved).execute();
      if (!id && job.lead_id) await convertLead(q, company.id, job.lead_id, customerId, { job_id: saved });
      // a job entered after it was done comes with its invoice, and with the payment when it was paid on the spot
      if (!id && job.completed) {
        const day = job.completed.slice(0, 10);
        const invoice = totals.total > 0 ? await ensureInvoice(q, company.id, saved, day) : null;
        if (invoice && job.paid)
          await q
            .insertInto("payments")
            .values({ company_id: company.id, job_id: saved, kind: "payment", method: job.paid, amount_cents: totals.total, paid_on: day, request_id: requestId })
            .onConflict((c) => c.columns(["company_id", "request_id"]).doNothing())
            .execute();
      }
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
export async function customerPlaces(customerId: string): Promise<{ type: "homeowner" | "business"; places: Place[]; assets: AssetOption[]; phones: string[]; email: string }> {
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
    const contacts = await q.selectFrom("customer_contacts").select(["type", "value"]).where("company_id", "=", company.id).where("customer_id", "=", id)
      .where("deleted_at", "is", null).orderBy("is_primary", "desc").orderBy("created_at").execute();
    return {
      phones: contacts.filter((c) => c.type === "phone").map((c) => c.value), email: contacts.find((c) => c.type === "email")?.value ?? "",
      type: customer.type, places: [...places.values()].slice(0, 12), assets,
    };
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
