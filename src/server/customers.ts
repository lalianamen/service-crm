import "server-only";
import { notFound } from "next/navigation";
import type { CustomerListQuery } from "@/schemas/customer";
import { MANAGERS, requireCompany } from "./context";

export const PAGE_SIZE = 25;

export async function listCustomers(query: CustomerListQuery) {
  const { supabase, company } = await requireCompany(MANAGERS);
  const [list, sources] = await Promise.all([
    supabase.rpc("list_customers", {
      p_company: company.id,
      p_query: query.q,
      p_filter: query.filter,
      p_type: query.type,
      p_source: query.source || undefined,
      p_sort: query.sort,
      p_limit: PAGE_SIZE,
      p_offset: (query.page - 1) * PAGE_SIZE,
    }),
    supabase.rpc("customer_sources", { p_company: company.id }),
  ]);
  if (list.error) throw list.error;
  if (sources.error) throw sources.error;
  return { rows: list.data, total: list.data[0]?.total ?? 0, sources: sources.data };
}

export async function getSources() {
  const { supabase, company } = await requireCompany(MANAGERS);
  const { data, error } = await supabase.rpc("customer_sources", { p_company: company.id });
  if (error) throw error;
  return data;
}

export async function getCustomer(id: string) {
  const { supabase, company } = await requireCompany(MANAGERS);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data, error } = await supabase
    .from("customers")
    .select("*, customer_contacts(*), addresses(*)")
    .eq("company_id", company.id)
    .eq("id", id)
    .is("customer_contacts.deleted_at", null)
    .is("addresses.deleted_at", null)
    .order("created_at", { referencedTable: "customer_contacts" })
    .order("created_at", { referencedTable: "addresses" })
    .maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  let billsTo: { id: string; display_name: string } | null = null;
  if (data.bills_to_customer_id) {
    const payer = await supabase
      .from("customers")
      .select("id, display_name")
      .eq("company_id", company.id)
      .eq("id", data.bills_to_customer_id)
      .maybeSingle();
    billsTo = payer.data;
  }
  return { ...data, billsTo };
}
export type Customer = Awaited<ReturnType<typeof getCustomer>>;

export async function getHistory(entity?: { type: string; id: string }, limit = 50) {
  const { supabase, company } = await requireCompany(MANAGERS);
  let query = supabase.from("activity_events").select("*").eq("company_id", company.id);
  if (entity) query = query.eq("entity_type", entity.type).eq("entity_id", entity.id);
  const { data, error } = await query.order("id", { ascending: false }).limit(limit);
  if (error) throw error;
  return data;
}
export type HistoryEvent = Awaited<ReturnType<typeof getHistory>>[number];
