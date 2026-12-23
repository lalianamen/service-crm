"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DbError } from "@/lib/db";
import { lineSchema } from "@/schemas/call";
import { requireCompany } from "./context";
import { errorCode, type FormState } from "./result";

export async function saveLine(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(["owner"]);
  const input = lineSchema.safeParse(Object.fromEntries(form));
  const id = z.union([z.literal(""), z.uuid()]).safeParse(form.get("id"));
  if (!input.success || !id.success) return { error: "bad_line" };
  try {
    await db<unknown>((q) =>
      id.data
        ? q.updateTable("phone_lines").set(input.data).where("company_id", "=", company.id).where("id", "=", id.data).execute()
        : q.insertInto("phone_lines").values({ ...input.data, company_id: company.id }).execute(),
    );
  } catch (error) {
    return { error: error instanceof DbError && error.code === "23505" ? "number_taken" : errorCode(error) };
  }
  revalidatePath("/settings/phone");
  return { ok: true };
}

export async function deleteLine(form: FormData) {
  const { db, company } = await requireCompany(["owner"]);
  const id = z.uuid().parse(form.get("id"));
  await db((q) => q.updateTable("phone_lines").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/settings/phone");
}
