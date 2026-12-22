import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { Database } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/server";

export type Role = Database["public"]["Enums"]["member_role"];
export const COMPANY_COOKIE = "crm_company";
export const MANAGERS: Role[] = ["owner", "office"];

export const getUser = cache(async () => {
  const supabase = await getSupabase();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return null;
  const meta = data.claims.user_metadata as { full_name?: string } | undefined;
  return { id: data.claims.sub, email: String(data.claims.email ?? ""), name: meta?.full_name ?? "" };
});

export const getMyCompanies = cache(async () => {
  const user = await getUser();
  if (!user) return [];
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("memberships")
    .select("role, companies!inner(id, name, industry, work_mode, timezone)")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .order("created_at");
  if (error) throw error;
  return data.map((m) => ({ role: m.role, ...m.companies }));
});

/**
 * The company the person works in now. The cookie is only a hint: the company must be in the
 * person's own list, which the database builds. Pass roles to close a page or an action to others.
 */
export async function requireCompany(roles?: Role[]) {
  const user = await getUser();
  if (!user) redirect("/login");
  const companies = await getMyCompanies();
  const wanted = (await cookies()).get(COMPANY_COOKIE)?.value;
  const company = companies.find((c) => c.id === wanted) ?? companies[0];
  if (!company) redirect("/welcome");
  if (roles && !roles.includes(company.role)) notFound();
  return { user, company, companies, supabase: await getSupabase() };
}
