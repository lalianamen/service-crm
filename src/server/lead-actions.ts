"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { leadSchema } from "@/schemas/lead";
import { MANAGERS, requireCompany } from "./context";
import { errorCode, type ErrorCode, type FormState } from "./result";

/** The same request twice gives the same lead. */
export async function createLead(input: unknown, requestId: string): Promise<{ id: string; fresh: boolean } | { error: ErrorCode }> {
  const { db, company } = await requireCompany(MANAGERS);
  const parsed = leadSchema.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(requestId).success) return { error: "invalid" };
  try {
    const lead = await db(async (q) => {
      const added = await q
        .insertInto("leads")
        .values({ ...parsed.data, company_id: company.id, request_id: requestId })
        .onConflict((c) => c.columns(["company_id", "request_id"]).doNothing())
        .returning("id")
        .executeTakeFirst();
      if (added) return { ...added, fresh: true };
      const existing = await q.selectFrom("leads").select("id").where("company_id", "=", company.id).where("request_id", "=", requestId).executeTakeFirstOrThrow();
      return { ...existing, fresh: false };
    });
    revalidatePath("/", "layout");
    return lead;
  } catch (error) {
    return { error: errorCode(error) };
  }
}

export async function saveLead(_: FormState, form: FormData): Promise<FormState> {
  const { requestId, ...data } = Object.fromEntries(form);
  const result = await createLead(data, String(requestId));
  if ("error" in result) return result;
  redirect(`/leads/${result.id}`);
}

export async function setLeadStatus(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const { id, status } = z.object({ id: z.uuid(), status: z.enum(["open", "lost"]) }).parse(Object.fromEntries(form));
  await db((q) => q.updateTable("leads").set({ status }).where("company_id", "=", company.id).where("id", "=", id).where("status", "<>", "converted").execute());
  revalidatePath("/", "layout");
}
