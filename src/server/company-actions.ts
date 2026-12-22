"use server";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LOCALE_COOKIE, locales } from "@/i18n/config";
import { env } from "@/lib/env";
import { getSupabase } from "@/lib/supabase/server";
import { companySchema, invitationSchema, memberRoleSchema, newCompanySchema } from "@/schemas/company";
import { COMPANY_COOKIE, getMyCompanies, requireCompany, type Role } from "./context";
import { errorCode, type FormState } from "./result";

const YEAR = 60 * 60 * 24 * 365;

async function remember(name: string, value: string) {
  (await cookies()).set(name, value, {
    path: "/",
    maxAge: YEAR,
    sameSite: "lax",
    httpOnly: true,
    secure: env.appUrl.startsWith("https://"),
  });
}

export async function createCompany(_: FormState, form: FormData): Promise<FormState> {
  const input = newCompanySchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("create_company", {
    p_name: input.data.name,
    p_industry: input.data.industry,
    p_request_id: input.data.requestId,
  });
  if (error) return { error: errorCode(error) };
  await remember(COMPANY_COOKIE, data);
  redirect("/");
}

export async function switchCompany(form: FormData) {
  const id = z.uuid().parse(form.get("companyId"));
  if ((await getMyCompanies()).some((c) => c.id === id)) await remember(COMPANY_COOKIE, id);
  // Always home: the page open now may belong to the previous company.
  redirect("/");
}

export async function updateCompany(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, company } = await requireCompany(["owner"]);
  const input = companySchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { data, error } = await supabase.from("companies").update(input.data).eq("id", company.id).select("id");
  if (error) return { error: errorCode(error) };
  if (!data.length) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: true };
}

export type InvitationState = FormState & { link?: string };

export async function createInvitation(_: InvitationState, form: FormData): Promise<InvitationState> {
  const { supabase, company, user } = await requireCompany(["owner"]);
  const input = invitationSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const token = randomBytes(32).toString("base64url");
  const { error } = await supabase.from("invitations").insert({
    company_id: company.id,
    role: input.data.role,
    label: input.data.label,
    token_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    created_by: user.id,
  });
  if (error) return { error: errorCode(error) };
  revalidatePath("/settings/team");
  // The only moment the token is visible. The database keeps its hash.
  return { ok: true, link: `${env.appUrl}/invite/${token}` };
}

export async function revokeInvitation(form: FormData) {
  const { supabase, company } = await requireCompany(["owner"]);
  const id = z.uuid().parse(form.get("id"));
  const { error } = await supabase
    .from("invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("company_id", company.id);
  if (error) throw new Error(errorCode(error));
  revalidatePath("/settings/team");
}

async function setMember(id: string, role: Role | null): Promise<FormState> {
  const { supabase, company } = await requireCompany(["owner"]);
  const { error } = await supabase.rpc("update_member", {
    p_company: company.id,
    p_member: id,
    p_role: role as Role, // null removes the person; the generated type does not know it is allowed
  });
  if (error) return { error: errorCode(error) };
  revalidatePath("/settings/team");
  return { ok: true };
}

export async function updateMember(_: FormState, form: FormData): Promise<FormState> {
  const input = memberRoleSchema.safeParse(Object.fromEntries(form));
  return input.success ? setMember(input.data.id, input.data.role) : { error: "invalid" };
}

export async function removeMember(form: FormData) {
  const result = await setMember(z.uuid().parse(form.get("id")), null);
  if (result.error) throw new Error(result.error);
}

export async function acceptInvitation(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("accept_invitation", { p_token: String(form.get("token") ?? "") });
  if (error) return { error: errorCode(error) };
  await remember(COMPANY_COOKIE, data);
  redirect("/");
}

export async function setLocale(form: FormData) {
  const locale = z.enum(locales).parse(form.get("locale"));
  await remember(LOCALE_COOKIE, locale);
  revalidatePath("/", "layout");
}
