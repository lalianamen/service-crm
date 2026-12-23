"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sql } from "kysely";
import { z } from "zod";
import { calculate } from "@/domain/money";
import type { Db } from "@/lib/db";
import { asUser } from "@/lib/db";
import { jobSchema, type JobInput } from "@/schemas/job";
import { MANAGERS, requireCompany } from "./context";
import { getEstimate, type EstimateOption } from "./estimates";
import type { SaveJobResult } from "./job-actions";
import { convertLead, customerOf, linesOf } from "./job-parts";
import { deliverWebhooks } from "./webhooks";
import { errorCode, type FormState } from "./result";
import { templateItems } from "./templates";

const hasJob = async (q: Db, estimate: string) =>
  Boolean(
    await q.selectFrom("jobs as j").innerJoin("estimate_options as o", "o.id", "j.estimate_option_id").select("j.id").where("o.estimate_id", "=", estimate).limit(1).executeTakeFirst(),
  );

/** Saves the estimate together with one of its options; `optionId` null adds an option. */
export async function saveEstimate(input: {
  id: string | null; optionId: string | null; requestId: string; updatedAt: string | null; ignoreDuplicates: boolean; data: JobInput;
}): Promise<SaveJobResult> {
  const { db, company } = await requireCompany(MANAGERS);
  const meta = z
    .object({ id: z.uuid().nullable(), optionId: z.uuid().nullable(), requestId: z.uuid(), updatedAt: z.iso.datetime().nullable(), ignoreDuplicates: z.boolean() })
    .safeParse(input);
  const parsed = jobSchema.safeParse(input.data);
  if (!meta.success || !parsed.success || !parsed.data.estimate) return { status: "error", error: "invalid" };
  const { id, optionId, requestId, updatedAt, ignoreDuplicates } = meta.data;
  const { estimate, place, ...form } = parsed.data;
  const lines = linesOf(form);
  const totals = calculate(lines, { type: form.discount_type, value: form.discount_value }, form.tax_rate);
  if (lines.some((l) => l.price_cents > 1_000_000_000)) return { status: "error", error: "invalid" };

  try {
    const result = await db(async (q): Promise<SaveJobResult> => {
      const estimates = q.selectFrom("estimates").where("company_id", "=", company.id);
      if (!id) {
        const again = await estimates.select("id").where("request_id", "=", requestId).executeTakeFirst();
        if (again) return { status: "saved", id: again.id };
      } else {
        const now = await estimates.select("updated_at").where("id", "=", id).where("deleted_at", "is", null).forUpdate().executeTakeFirst();
        if (!now) return { status: "error", error: "not_found" };
        if (now.updated_at !== updatedAt) return { status: "error", error: "job_changed" };
        if (await hasJob(q, id)) return { status: "error", error: "estimate_has_job" };
      }
      const customer = await customerOf(q, company.id, requestId, parsed.data, ignoreDuplicates);
      if (typeof customer !== "string") return { status: "duplicates", duplicates: customer };
      const { do_not_service } = await q.selectFrom("customers").select("do_not_service").where("id", "=", customer).executeTakeFirstOrThrow();
      if (do_not_service && !id) return { status: "error", error: "do_not_service" };

      for (const line of lines)
        if (line.save_to_price) {
          const { rows } = await sql<{ id: string }>`select private.save_line_to_price(${company.id}, ${JSON.stringify(line)}) as id`.execute(q);
          line.price_item_id = rows[0].id;
        }
      const { note: address_note, ...address } = place.street ? place : { street: "", unit: "", city: "", state: "", zip: "", note: "" };
      const header = {
        ...address, address_note, customer_id: customer, title: form.title || lines[0]?.name || "", note: form.note, valid_until: estimate.valid_until, message: estimate.message,
      };
      const saved = id
        ? await q.updateTable("estimates").set(header).where("id", "=", id).returning("id").executeTakeFirstOrThrow()
        : await q
            .insertInto("estimates")
            .values({ ...header, company_id: company.id, issuer_id: company.id, request_id: requestId, number: sql<number>`private.next_number(${company.id}, 'estimate')` })
            .returning("id")
            .executeTakeFirstOrThrow();

      if (!id && form.lead_id) await convertLead(q, company.id, form.lead_id, customer, { estimate_id: saved.id });
      const option = {
        name: estimate.option_name, items: JSON.stringify(templateItems.parse(lines.map((l) => ({ ...l, cost_cents: l.cost_cents })))),
        discount_type: form.discount_type, discount_value: form.discount_value, tax_rate: form.tax_rate,
        subtotal_cents: totals.subtotal, discount_cents: totals.discount, tax_cents: totals.tax, total_cents: totals.total,
      };
      const options = q.selectFrom("estimate_options").where("estimate_id", "=", saved.id).where("deleted_at", "is", null);
      let changed = true;
      if (optionId) {
        const same = await options
          .select("id")
          .where("id", "=", optionId)
          .where(sql<boolean>`(name, items, discount_type::text, discount_value, tax_rate) = (${option.name}, ${option.items}::jsonb, ${option.discount_type}, ${option.discount_value}, ${option.tax_rate}::numeric)`)
          .executeTakeFirst();
        changed = !same;
        if (changed) {
          const row = await q.updateTable("estimate_options").set(option).where("id", "=", optionId).where("estimate_id", "=", saved.id).where("deleted_at", "is", null).returning("id").executeTakeFirst();
          if (!row) throw new Error("no such option");
        }
      } else {
        const { count } = await options.select((e) => e.fn.countAll<number>().as("count")).executeTakeFirstOrThrow();
        if (count >= 10) return { status: "error", error: "too_many_options" };
        await q.insertInto("estimate_options").values({ ...option, company_id: company.id, estimate_id: saved.id, position: count }).execute();
      }
      if (id && changed) await reopen(q, saved.id);
      return { status: "saved", id: saved.id };
    });
    if (result.status === "saved") revalidatePath("/", "layout");
    return result;
  } catch (error) {
    return { status: "error", error: errorCode(error) };
  }
}

/** Another content is another offer: an answer given before does not count for it. */
async function reopen(q: Db, estimate: string) {
  await q
    .updateTable("estimate_options")
    .set({ status: "draft", answered_at: null, answered_by: null, answered_name: "" })
    .where("estimate_id", "=", estimate)
    .where("deleted_at", "is", null)
    .where("status", "<>", "draft")
    .execute();
  await q.updateTable("estimates").set({ outcome: "open" }).where("id", "=", estimate).where("outcome", "<>", "open").execute();
}

export async function deleteOption(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const { id, estimate } = z.object({ id: z.uuid(), estimate: z.uuid() }).parse(Object.fromEntries(form));
  await db(async (q) => {
    const rows = await q.selectFrom("estimate_options").select("id").where("company_id", "=", company.id).where("estimate_id", "=", estimate).where("deleted_at", "is", null).forUpdate().execute();
    if (rows.length < 2 || !rows.some((r) => r.id === id) || (await hasJob(q, estimate))) return;
    await q.updateTable("estimate_options").set({ deleted_at: new Date().toISOString() }).where("id", "=", id).execute();
    await reopen(q, estimate);
  });
  revalidatePath("/", "layout");
}

export async function setEstimateDeleted(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  const deleted_at = form.get("deleted") === "true" ? new Date().toISOString() : null;
  await db((q) => q.updateTable("estimates").set({ deleted_at }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/", "layout");
}

export async function setEstimateIssuer(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = z.object({ id: z.uuid(), issuer_id: z.uuid() }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { id, issuer_id } = input.data;
  try {
    const result = await db(async (q): Promise<FormState> => {
      const now = await q.selectFrom("estimates").select("issuer_id").where("company_id", "=", company.id).where("id", "=", id).forUpdate().executeTakeFirst();
      if (!now) return { error: "not_found" };
      if (now.issuer_id === issuer_id) return { ok: true };
      if (await q.selectFrom("document_revisions").select("id").where("estimate_id", "=", id).limit(1).executeTakeFirst()) return { error: "invoice_sent" };
      await q.updateTable("estimates").set({ issuer_id, number: sql<number>`private.next_number(${issuer_id}, 'estimate')` }).where("id", "=", id).execute();
      return { ok: true };
    });
    revalidatePath("/", "layout");
    return result;
  } catch (error) {
    return { error: errorCode(error) };
  }
}

/** The answer the customer gave by phone or in person. */
export async function noteAnswer(form: FormData) {
  const { db, company, user } = await requireCompany(MANAGERS);
  const { id, option } = z.object({ id: z.uuid(), option: z.union([z.literal("").transform(() => null), z.uuid()]) }).parse(Object.fromEntries(form));
  await db((q) => sql`select note_answer(${company.id}, ${id}, ${option}, ${user.name || user.email})`.execute(q));
  revalidatePath("/", "layout");
}

/** One job for an approved option: the option itself is the request id, so a second press opens the same job. */
export async function createJobFromEstimate(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const { id, option: optionId } = z.object({ id: z.uuid(), option: z.uuid() }).parse(Object.fromEntries(form));
  const e = await getEstimate(id);
  const option = e.options.find((o) => o.id === optionId);
  if (!option || option.status !== "approved" || e.deleted_at) return;
  const job = await db(async (q) => {
    const data = JSON.stringify({ ...jobData(e, option), work_mode: e.street ? "field" : company.work_mode });
    const { rows } = await sql<{ id: string }>`select save_job(${company.id}, null, ${option.id}, ${data}) as id`.execute(q);
    await q.updateTable("jobs").set({ estimate_option_id: option.id }).where("id", "=", rows[0].id).where("estimate_option_id", "is", null).execute();
    return rows[0].id;
  });
  revalidatePath("/", "layout");
  redirect(`/jobs/${job}`);
}
const jobData = (e: Awaited<ReturnType<typeof getEstimate>>, o: EstimateOption) => ({
  customer_id: e.customer_id, title: e.title, street: e.street, unit: e.unit, city: e.city, state: e.state, zip: e.zip, address_note: e.address_note, note: e.note,
  discount_type: o.discount_type, discount_value: o.discount_value, tax_rate: o.tax_rate,
  subtotal_cents: o.subtotal_cents, discount_cents: o.discount_cents, tax_cents: o.tax_cents, total_cents: o.total_cents, assignees: [],
  items: o.items.map((i) => ({ ...i, id: null, children: i.children.map((c) => ({ ...c, id: null, kind: i.kind })) })),
});

/** From the public page: the token is checked in the database, there is no account behind it. */
export async function answerEstimate(_: FormState, form: FormData): Promise<FormState> {
  const input = z
    .object({ token: z.string().regex(/^[\w-]{43}$/), version: z.coerce.number().int(), option: z.union([z.literal("").transform(() => null), z.uuid()]), name: z.string().trim().max(200) })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { token, version, option, name } = input.data;
  try {
    await asUser(null, (q) => sql`select answer_estimate(${token}, ${version}, ${option}, ${name})`.execute(q));
  } catch (error) {
    return { error: errorCode(error) };
  }
  after(deliverWebhooks);
  revalidatePath(`/d/${token}`);
  return { ok: true };
}
