"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import { customerSchema, type CustomerInput } from "@/schemas/customer";
import { assetFields } from "@/schemas/job";
import { MANAGERS, requireCompany } from "./context";
import type { CustomerRow } from "./customers";
import { errorCode, type ErrorCode, type FormState } from "./result";

export type Duplicate = { id: string; display_name: string; reason: string; matched: string };
export type SaveCustomerResult =
  | { status: "saved"; id: string }
  | { status: "duplicates"; duplicates: Duplicate[] }
  | { status: "error"; error: ErrorCode };

export async function saveCustomer(input: {
  id: string | null;
  requestId: string;
  ignoreDuplicates: boolean;
  data: CustomerInput;
}): Promise<SaveCustomerResult> {
  const { db, company } = await requireCompany(MANAGERS);
  const meta = z
    .object({ id: z.uuid().nullable(), requestId: z.uuid(), ignoreDuplicates: z.boolean() })
    .safeParse(input);
  const data = customerSchema.safeParse(input.data);
  if (!meta.success || !data.success) return { status: "error", error: "invalid" };
  const { id, requestId, ignoreDuplicates } = meta.data;

  const json = JSON.stringify(data.data);
  try {
    const result = await db(async (q): Promise<SaveCustomerResult> => {
      if (!id) {
        // A repeated submit (double tap, lost connection) must open the customer already saved.
        const again = await q
          .selectFrom("customers")
          .select("id")
          .where("company_id", "=", company.id)
          .where("request_id", "=", requestId)
          .executeTakeFirst();
        if (again) return { status: "saved", id: again.id };
      }
      if (!ignoreDuplicates) {
        const { rows } = await sql<Duplicate>`select * from find_customer_duplicates(${company.id}, ${id}, ${json})`.execute(q);
        if (rows.length) return { status: "duplicates", duplicates: rows };
      }
      const { rows } = await sql<{ id: string }>`select save_customer(${company.id}, ${id}, ${requestId}, ${json}) as id`.execute(q);
      return { status: "saved", id: rows[0].id };
    });
    if (result.status === "saved") {
      revalidatePath("/customers");
      revalidatePath(`/customers/${result.id}`);
    }
    return result;
  } catch (error) {
    return { status: "error", error: errorCode(error) };
  }
}

export async function setCustomerDeleted(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  const deleted_at = form.get("deleted") === "true" ? new Date().toISOString() : null;
  await db((q) =>
    q
      .updateTable("customers")
      .set({ deleted_at })
      .where("company_id", "=", company.id)
      .where("id", "=", id)
      // everything of a merged card is in the other one
      .where("merged_into", "is", null)
      .execute(),
  );
  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
}

/** Suggestions for the "who pays" field. */
export async function searchPayers(query: string, exclude: string | null) {
  const { db, company } = await requireCompany(MANAGERS);
  const text = z.string().max(200).parse(query);
  const { rows } = await db((q) =>
    sql<CustomerRow>`select * from list_customers(${company.id}, p_query => ${text}, p_limit => 6)`.execute(q),
  );
  return rows.filter((c) => c.id !== exclude).map(({ id, display_name, phone }) => ({ id, display_name, phone }));
}

const assetSchema = z.object({
  ...assetFields,
  id: z.union([z.literal("").transform(() => null), z.uuid()]),
  customer: z.uuid(),
  note: z.string().trim().max(1000),
});
/** What the customer owns and we repair. */
export async function saveAsset(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = assetSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { id, customer, ...values } = input.data;
  try {
    await db<unknown>((q) =>
      id
        ? q.updateTable("customer_assets").set(values).where("company_id", "=", company.id).where("customer_id", "=", customer).where("id", "=", id).execute()
        : q.insertInto("customer_assets").values({ ...values, company_id: company.id, customer_id: customer }).execute(),
    );
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath(`/customers/${customer}`);
  return { ok: true };
}

export async function deleteAsset(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  await db((q) =>
    q.updateTable("customer_assets").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute(),
  );
  revalidatePath("/customers/[id]", "page");
}

/** Always a decision of a person: nothing calls this by itself. */
export async function mergeCustomers(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const { keep, remove } = z.object({ keep: z.uuid(), remove: z.uuid() }).parse(Object.fromEntries(form));
  await db((q) => sql`select merge_customers(${company.id}, ${keep}, ${remove})`.execute(q));
  revalidatePath("/", "layout");
  redirect(`/customers/${keep}`);
}
