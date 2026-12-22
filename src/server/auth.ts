import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { Kysely, PostgresDialect, sql } from "kysely";
import { newPool } from "@/lib/db";
import { env } from "@/lib/env";
import { sendMail } from "@/lib/mail";

type AuthDb = { users: { id: string } };

let db: Kysely<AuthDb> | undefined;
/** A separate database login: the rest of the site cannot read passwords and sessions. */
const getDb = () =>
  (db ??= new Kysely<AuthDb>({ dialect: new PostgresDialect({ pool: newPool(env.authDatabaseUrl) }) }).withSchema("auth"));

function create() {
  return betterAuth({
    appName: "Service CRM",
    baseURL: env.appUrl,
    secret: env.authSecret,
    database: { db: getDb(), type: "postgres" },
    user: { modelName: "users" },
    // People sign in again every 30 days. Pages cannot prolong a cookie, so nothing is prolonged silently.
    // freshAge 0: connecting and disconnecting Google asks for the password instead.
    session: { expiresIn: 60 * 60 * 24 * 30, disableSessionRefresh: true, freshAge: 0 },
    socialProviders: env.google
      ? {
          google: {
            ...env.google,
            // Lets a person with several Google accounts pick one.
            prompt: "select_account",
            // Registration stays closed: signInWithGoogle opens it after its own check.
            disableImplicitSignUp: true,
            mapProfileToUser: () => ({ image: undefined }),
          },
        }
      : {},
    account: {
      accountLinking: {
        // A Google account is joined to an existing one only by its signed-in owner, in the settings.
        disableImplicitLinking: true,
        allowDifferentEmails: true,
      },
    },
    databaseHooks: {
      // The site never calls Google on a person's behalf, so their tokens are not kept.
      account: { create: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) },
        update: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) } },
    },
    onAPIError: { errorURL: `${env.appUrl}/login` },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      async sendResetPassword({ user, token }) {
        const t = await getTranslations("mail");
        const link = `${env.appUrl}/reset-password?token=${token}`;
        // After the answer, so its timing does not tell whether the account exists.
        after(async () => {
          try {
            await sendMail(user.email, t("resetSubject"), t("resetText", { link }));
          } catch {
            console.error("mail error");
          }
        });
      },
    },
    advanced: {
      cookiePrefix: "crm",
      useSecureCookies: env.appUrl.startsWith("https://"),
      database: { generateId: "uuid" },
    },
    plugins: [twoFactor({ issuer: "Service CRM" }), nextCookies()],
    logger: { disabled: true },
    telemetry: { enabled: false },
  });
}

const NO_TOKENS = { accessToken: null, refreshToken: null, idToken: null };

let auth: ReturnType<typeof create> | undefined;
/** Called only from the server. Of its HTTP interface only the return from Google is published. */
export const getAuth = () => (auth ??= create());

/** Counts an attempt and says whether it is still within the limit. */
export async function allowAttempt(action: string, subject: string, max: number, minutes: number) {
  const key = createHash("sha256").update(`${action}:${subject}`).digest("hex");
  const { rows } = await sql<{ ok: boolean }>`select auth.allow_attempt(${key}, ${max}, ${minutes * 60}) as ok`.execute(getDb());
  return rows[0].ok;
}

export async function hasUsers() {
  return (await getDb().selectFrom("users").select("id").limit(1).execute()).length > 0;
}
