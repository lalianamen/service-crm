"use server";

import { revalidatePath } from "next/cache";
import { sql } from "kysely";
import { z } from "zod";
import { blockShows, itemKinds } from "@/domain/blocks";
import { MANAGERS, requireCompany } from "./context";

const showSchema = z.object({ of: z.enum(["estimates", "jobs"]), id: z.uuid(), kind: z.enum(itemKinds), show: z.enum(blockShows) });

const issuerSchema = z.object({ of: z.enum(["estimates", "invoices"]), id: z.uuid(), issuer_id: z.uuid() });

/** Another company on the document. Its number stays; copies sent before keep the company they were sent with. */
export async function setIssuer(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const { of, id, issuer_id } = issuerSchema.parse(Object.fromEntries(form));
  // whose companies may be chosen is checked by a trigger
  await db((q) => q.updateTable(of).set({ issuer_id }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/", "layout");
}

/** What the customer sees of one block, chosen right before printing or sending. The lines and the total stay the same. */
export async function setBlockShow(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const { of, id, kind, show } = showSchema.parse(Object.fromEntries(form));
  await db((q) =>
    q
      .updateTable(of)
      .set({ block_show: show === "prices" ? sql`block_show - ${kind}::text` : sql`block_show || jsonb_build_object(${kind}::text, ${show}::text)` })
      .where("company_id", "=", company.id)
      .where("id", "=", id)
      .execute(),
  );
  revalidatePath("/", "layout");
}
