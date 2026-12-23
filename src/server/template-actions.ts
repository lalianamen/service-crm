"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MANAGERS, requireCompany } from "./context";
import { getJob } from "./jobs";
import type { FormState } from "./result";
import { templateItems } from "./templates";

/** Saves the items of a job as a template. The same name again replaces the old one. */
export async function saveTemplate(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = z.object({ job: z.uuid(), name: z.string().trim().min(1).max(200) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const job = await getJob(input.data.job);
  // the schema leaves out everything a template does not need
  const items = JSON.stringify(templateItems.parse(job.items));
  await db(async (q) => {
    const same = await q
      .updateTable("job_templates")
      .set({ items })
      .where("company_id", "=", company.id)
      .where("deleted_at", "is", null)
      .where((e) => e(e.fn("lower", ["name"]), "=", input.data.name.toLowerCase()))
      .executeTakeFirst();
    if (!same.numUpdatedRows) await q.insertInto("job_templates").values({ company_id: company.id, name: input.data.name, items }).execute();
  });
  revalidatePath("/price-book/templates");
  return { ok: true };
}

export async function deleteTemplate(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  await db((q) =>
    q.updateTable("job_templates").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute(),
  );
  revalidatePath("/price-book/templates");
}
