"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { invoiceSchema, paymentSchema, refundSchema } from "@/schemas/document";
import { MANAGERS, requireCompany } from "./context";
import { ensureInvoice, todayIn } from "./invoices";
import { errorCode, type FormState } from "./result";

export async function createInvoice(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const job = z.uuid().parse(form.get("job"));
  const id = await db((q) => ensureInvoice(q, company.id, job, todayIn(company.timezone)));
  revalidatePath("/", "layout");
  if (id) redirect(`/invoices/${id}`);
}

export async function updateInvoice(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = invoiceSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { id, ...values } = input.data;
  try {
    const saved = await db((q) => q.updateTable("invoices").set(values).where("company_id", "=", company.id).where("id", "=", id).where("status", "<>", "void").returning("id").execute());
    if (!saved.length) return { error: "not_found" };
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The invoice stays in the list as void, its links stop working. Payments belong to the job and remain. */
export async function voidInvoice(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  await db((q) => q.updateTable("invoices").set({ status: "void" }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/", "layout");
}

async function addPayment(values: { job: string; requestId: string; amount: number; method: string; paid_on: string; check_number: string; note: string; kind: string; refund_of?: string }): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const { job, requestId, amount, ...rest } = values;
  try {
    // the same form sent twice is one payment
    await db((q) =>
      q
        .insertInto("payments")
        .values({ ...rest, company_id: company.id, job_id: job, request_id: requestId, amount_cents: amount })
        .onConflict((c) => c.columns(["company_id", "request_id"]).doNothing())
        .execute(),
    );
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function savePayment(_: FormState, form: FormData): Promise<FormState> {
  const input = paymentSchema.safeParse(Object.fromEntries(form));
  return input.success ? addPayment(input.data) : { error: "invalid" };
}
export async function saveRefund(_: FormState, form: FormData): Promise<FormState> {
  const input = refundSchema.safeParse(Object.fromEntries(form));
  return input.success ? addPayment({ ...input.data, kind: "refund" }) : { error: "invalid" };
}

/** For a payment typed by mistake. Money really given back is a refund. */
export async function deletePayment(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  await db((q) => q.updateTable("payments").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/", "layout");
}
