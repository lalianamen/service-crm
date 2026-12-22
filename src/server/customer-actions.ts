"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { customerSchema, type CustomerInput } from "@/schemas/customer";
import { MANAGERS, requireCompany } from "./context";
import { errorCode, type ErrorCode } from "./result";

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
  const { supabase, company } = await requireCompany(MANAGERS);
  const meta = z
    .object({ id: z.uuid().nullable(), requestId: z.uuid(), ignoreDuplicates: z.boolean() })
    .safeParse(input);
  const data = customerSchema.safeParse(input.data);
  if (!meta.success || !data.success) return { status: "error", error: "invalid" };
  const { id, requestId, ignoreDuplicates } = meta.data;

  if (!id) {
    // A repeated submit (double tap, lost connection) must open the customer already saved.
    const again = await supabase
      .from("customers")
      .select("id")
      .eq("company_id", company.id)
      .eq("request_id", requestId)
      .maybeSingle();
    if (again.data) return { status: "saved", id: again.data.id };
  }

  if (!ignoreDuplicates) {
    const found = await supabase.rpc("find_customer_duplicates", {
      p_company: company.id,
      p_exclude: id as string,
      p_data: data.data,
    });
    if (found.error) return { status: "error", error: errorCode(found.error) };
    if (found.data.length) return { status: "duplicates", duplicates: found.data };
  }

  const saved = await supabase.rpc("save_customer", {
    p_company: company.id,
    p_id: id as string,
    p_request_id: requestId,
    p_data: data.data,
  });
  if (saved.error) return { status: "error", error: errorCode(saved.error) };
  revalidatePath("/customers");
  revalidatePath(`/customers/${saved.data}`);
  return { status: "saved", id: saved.data };
}

export async function setCustomerDeleted(form: FormData) {
  const { supabase, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  const { error } = await supabase
    .from("customers")
    .update({ deleted_at: form.get("deleted") === "true" ? new Date().toISOString() : null })
    .eq("company_id", company.id)
    .eq("id", id);
  if (error) throw new Error(errorCode(error));
  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
}

/** Suggestions for the "who pays" field. */
export async function searchPayers(query: string, exclude: string | null) {
  const { supabase, company } = await requireCompany(MANAGERS);
  const { data, error } = await supabase.rpc("list_customers", {
    p_company: company.id,
    p_query: z.string().max(200).parse(query),
    p_limit: 6,
  });
  if (error) throw new Error(errorCode(error));
  return data.filter((c) => c.id !== exclude).map(({ id, display_name, phone }) => ({ id, display_name, phone }));
}
