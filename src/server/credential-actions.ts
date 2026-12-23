"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { companyKinds, credentialSchema } from "@/schemas/credential";
import { MANAGERS, requireCompany } from "./context";
import { errorCode, type FormState } from "./result";

const LIST = "/settings/licenses";
/** What the record is and whose it is: said once, when it is made. */
const newSchema = z.object({ requestId: z.uuid(), owner: z.uuid(), kind: z.enum([...companyKinds, "certificate"]) });

export async function saveCredential(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const given = Object.fromEntries(form);
  const input = credentialSchema.safeParse(given);
  if (!input.success) {
    const known = (["empty", "dates"] as const).find((x) => input.error.issues.some((i) => i.message === x));
    return { error: known === "empty" ? "credential_empty" : known === "dates" ? "credential_dates" : "invalid" };
  }
  try {
    if (id) {
      const saved = await db((q) =>
        q.updateTable("credentials").set(input.data).where("company_id", "=", company.id).where("id", "=", id).where("deleted_at", "is", null).returning("id").execute(),
      );
      if (!saved.length) return { error: "not_found" };
    } else {
      const { requestId, owner, kind } = newSchema.parse(given);
      await db((q) =>
        q
          .insertInto("credentials")
          .values({ ...input.data, company_id: company.id, request_id: requestId, kind, [kind === "certificate" ? "member_id" : "issuer_id"]: owner })
          .onConflict((c) => c.columns(["company_id", "request_id"]).doNothing())
          .execute(),
      );
    }
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/", "layout");
  redirect(LIST);
}

export async function deleteCredential(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  await db((q) => q.updateTable("credentials").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/", "layout");
  redirect(LIST);
}
