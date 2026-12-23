"use server";

import { revalidatePath } from "next/cache";
import { sql } from "kysely";
import { z } from "zod";
import { importSchema, type ImportReport, type ImportRequest } from "@/schemas/import";
import { requireCompany } from "./context";
import { importRows } from "./import";
import { errorCode, type ErrorCode, type FormState } from "./result";

/** Leaves the transaction, so that a trial changes nothing. */
class Trial extends Error {
  constructor(readonly report: ImportReport) {
    super("trial");
  }
}

export async function runImport(input: ImportRequest): Promise<{ report: ImportReport } | { error: ErrorCode }> {
  const { db, company } = await requireCompany(["owner"]);
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const { kind, file, dry, states, rows } = parsed.data;
  try {
    const report = await db(async (q) => {
      // two presses at once wait for each other, and the second finds everything imported
      await sql`select pg_advisory_xact_lock(hashtextextended(${company.id}, 5))`.execute(q);
      const { report, records } = await importRows(q, { company, kind, states }, rows);
      if (dry) throw new Trial(report);
      if (records.length) {
        const { id } = await q.insertInto("imports").values({ company_id: company.id, kind, file_name: file, report: JSON.stringify(report) }).returning("id").executeTakeFirstOrThrow();
        for (let i = 0; i < records.length; i += 500)
          await q.insertInto("import_records").values(records.slice(i, i + 500).map((r) => ({ ...r, company_id: company.id, import_id: id }))).execute();
      }
      return report;
    });
    revalidatePath("/", "layout");
    return { report };
  } catch (error) {
    return error instanceof Trial ? { report: error.report } : { error: errorCode(error) };
  }
}

export async function undoImport(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(["owner"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "invalid" };
  try {
    await db((q) => sql`select undo_import(${company.id}, ${id.data})`.execute(q));
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
