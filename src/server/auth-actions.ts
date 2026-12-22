"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import QRCode from "qrcode";
import { safeNext, withNext } from "@/lib/paths";
import { codeSchema, currentPasswordSchema, emailSchema, loginSchema, passwordSchema, signupSchema } from "@/schemas/auth";
import { allowAttempt, getAuth } from "./auth";
import { COMPANY_COOKIE } from "./context";
import { maySignUp } from "./invitations";
import type { ErrorCode, FormState } from "./result";

function authError(error: unknown): ErrorCode {
  if (!(error instanceof APIError)) {
    console.error("auth error", error instanceof Error ? error.name : "unknown");
    return "unknown";
  }
  if (error.status === "TOO_MANY_REQUESTS") return "too_many_attempts";
  switch (error.body?.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "wrong_credentials";
    case "INVALID_PASSWORD":
      return "wrong_password";
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
      return "weak_password";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "email_taken";
    case "INVALID_CODE":
    case "INVALID_BACKUP_CODE":
      return "wrong_code";
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
      return "too_many_attempts";
    case "INVALID_TWO_FACTOR_COOKIE":
    case "INVALID_TOKEN":
      return "link_expired";
    default:
      console.error("auth error", error.body?.code ?? error.status);
      return "unknown";
  }
}

/** The visitor's address as Netlify reports it. Elsewhere it is unknown, and limits go by email only. */
const visitor = async () => (await headers()).get("x-nf-client-connection-ip");

async function mayTry(action: string, email: string, perEmail: number) {
  const ip = await visitor();
  const checks = await Promise.all([
    // The limit per email is per visitor too, so a stranger cannot lock the owner out.
    allowAttempt(action, `${email}|${ip}`, perEmail, 15),
    allowAttempt(action, email, perEmail * 10, 15),
    ip === null || allowAttempt(action, ip, 50, 15),
  ]);
  return checks.every(Boolean);
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const input = loginSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const next = safeNext(form.get("next"));
  let needsCode: boolean;
  try {
    if (!(await mayTry("login", input.data.email, 10))) return { error: "too_many_attempts" };
    const result = await getAuth().api.signInEmail({ body: input.data, headers: await headers() });
    needsCode = "twoFactorRedirect" in result;
  } catch (error) {
    return { error: authError(error) };
  }
  redirect(needsCode ? withNext("/login/code", next) : next);
}

/** The second step of signing in: a code from the phone, or one of the spare codes. */
export async function loginWithCode(_: FormState, form: FormData): Promise<FormState> {
  const input = codeSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "wrong_code" };
  const { code, trustDevice } = input.data;
  try {
    const request = { body: { code, trustDevice }, headers: await headers() };
    if (/^\d{6}$/.test(code)) await getAuth().api.verifyTOTP(request);
    else await getAuth().api.verifyBackupCode(request);
  } catch (error) {
    return { error: authError(error) };
  }
  redirect(safeNext(form.get("next")));
}

export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const input = signupSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const next = safeNext(form.get("next"));
  try {
    if (!(await maySignUp(next, form.get("setup")))) return { error: "signup_closed" };
    if (!(await mayTry("signup", input.data.email, 10))) return { error: "too_many_attempts" };
    await getAuth().api.signUpEmail({ body: input.data, headers: await headers() });
  } catch (error) {
    return { error: authError(error) };
  }
  redirect(next);
}

export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const input = emailSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  try {
    if (!(await mayTry("reset", input.data.email, 3))) return { error: "too_many_attempts" };
    await getAuth().api.requestPasswordReset({ body: input.data });
  } catch (error) {
    return { error: authError(error) };
  }
  // The same answer for known and unknown emails, so the form does not reveal who has an account.
  return { notice: "check_email" };
}

export async function setPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = passwordSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "weak_password" };
  try {
    await getAuth().api.resetPassword({
      body: { newPassword: input.data.password, token: String(form.get("token") ?? "") },
    });
  } catch (error) {
    return { error: authError(error) };
  }
  redirect("/login?notice=password_changed");
}

export type TwoFactorState = FormState & { setup?: { qr: string; secret: string; backupCodes: string[] } };

/** First step: shows the picture for the phone. Nothing changes until a code from it is confirmed. */
export async function startTwoFactor(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const input = currentPasswordSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "wrong_password" };
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session || session.user.twoFactorEnabled) return { error: "invalid" };
    if (!(await mayTry("password", session.user.email, 10))) return { error: "too_many_attempts" };
    const started = await auth.api.enableTwoFactor({ body: input.data, headers: await headers() });
    if (started.method !== "totp") return { error: "unknown" };
    const { totpURI, backupCodes } = started;
    return {
      setup: {
        qr: await QRCode.toDataURL(totpURI, { margin: 1, width: 440 }),
        secret: new URL(totpURI).searchParams.get("secret") ?? "",
        backupCodes,
      },
    };
  } catch (error) {
    return { error: authError(error) };
  }
}

export async function confirmTwoFactor(_: FormState, form: FormData): Promise<FormState> {
  const input = codeSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "wrong_code" };
  try {
    await getAuth().api.verifyTOTP({ body: { code: input.data.code }, headers: await headers() });
  } catch (error) {
    return { error: authError(error) };
  }
  // The session was replaced, and this request still carries the old cookie, so the page opens anew.
  redirect("/settings/security");
}

export async function disableTwoFactor(_: FormState, form: FormData): Promise<FormState> {
  const input = currentPasswordSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "wrong_password" };
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { error: "invalid" };
    if (!(await mayTry("password", session.user.email, 10))) return { error: "too_many_attempts" };
    await auth.api.disableTwoFactor({ body: input.data, headers: await headers() });
  } catch (error) {
    return { error: authError(error) };
  }
  // The session was replaced, and this request still carries the old cookie, so the page opens anew.
  redirect("/settings/security");
}

export async function logout() {
  await getAuth().api.signOut({ headers: await headers() });
  (await cookies()).delete(COMPANY_COOKIE);
  redirect("/login");
}
