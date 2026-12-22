"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { safeNext } from "@/lib/paths";
import { getSupabase } from "@/lib/supabase/server";
import { emailSchema, loginSchema, passwordSchema, signupSchema } from "@/schemas/auth";
import { COMPANY_COOKIE } from "./context";
import type { ErrorCode, FormState } from "./result";

function authError(error: { code?: string; status?: number }): ErrorCode {
  if (error.status === 429) return "too_many_attempts";
  switch (error.code) {
    case "invalid_credentials":
      return "wrong_credentials";
    case "weak_password":
      return "weak_password";
    case "user_already_exists":
    case "email_exists":
      return "email_taken";
    default:
      console.error("auth error", error.code ?? "no code");
      return "unknown";
  }
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const input = loginSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const supabase = await getSupabase();
  const { error } = await supabase.auth.signInWithPassword(input.data);
  if (error) return { error: authError(error) };
  redirect(safeNext(form.get("next")));
}

export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const input = signupSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const next = safeNext(form.get("next"));
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.signUp({
    email: input.data.email,
    password: input.data.password,
    options: {
      data: { full_name: input.data.name },
      emailRedirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: authError(error) };
  // Without a session the project requires the email to be confirmed first.
  if (!data.session) return { notice: "check_email" };
  redirect(next);
}

export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const input = emailSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const supabase = await getSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(input.data.email, {
    redirectTo: `${env.appUrl}/auth/callback?next=/reset-password`,
  });
  if (error?.status === 429) return { error: "too_many_attempts" };
  if (error) console.error("auth error", error.code ?? "no code");
  // The same answer for known and unknown emails, so the form does not reveal who has an account.
  return { notice: "check_email" };
}

export async function setPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = passwordSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "weak_password" };
  const supabase = await getSupabase();
  const { error } = await supabase.auth.updateUser(input.data);
  if (error) return { error: authError(error) };
  redirect("/");
}

export async function logout() {
  const supabase = await getSupabase();
  await supabase.auth.signOut({ scope: "local" });
  (await cookies()).delete(COMPANY_COOKIE);
  redirect("/login");
}
