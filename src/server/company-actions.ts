"use server";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import { LOCALE_COOKIE, locales } from "@/i18n/config";
import { env } from "@/lib/env";
import { asUser, type Db } from "@/lib/db";
import { companySchema, invitationSchema, issuerSchema, memberRoleSchema, newCompanySchema, newIssuerSchema } from "@/schemas/company";
import { COMPANY_COOKIE, getMyCompanies, getUser, requireCompany, type Role } from "./context";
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
  const user = await getUser();
  if (!user) redirect("/login");
  const { name, industry, requestId } = input.data;
  let id: string;
  try {
    id = await asUser(user.id, async (db) => {
      const { rows } = await sql<{ id: string }>`select create_company(${name}, ${industry}, ${requestId}) as id`.execute(db);
      return rows[0].id;
    });
  } catch (error) {
    return { error: errorCode(error) };
  }
  await remember(COMPANY_COOKIE, id);
  redirect("/");
}

export async function switchCompany(form: FormData) {
  const id = z.uuid().parse(form.get("companyId"));
  if ((await getMyCompanies()).some((c) => c.id === id)) await remember(COMPANY_COOKIE, id);
  // Always home: the page open now may belong to the previous company.
  redirect("/");
}

/** One more company over the same customers, jobs and prices: documents may go out in its name. */
export async function addIssuer(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(["owner"]);
  const input = newIssuerSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { name, requestId } = input.data;
  let id: string;
  try {
    id = await db(async (q) => (await sql<{ id: string }>`select add_issuer(${company.id}, ${name}, ${requestId}) as id`.execute(q)).rows[0].id);
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/", "layout");
  redirect(`/settings/company?id=${id}`);
}

/** The company the person works in, or one of those added to its base. */
const editable = (q: Db, company: string, id: string) =>
  q.updateTable("companies").where("id", "=", id).where((e) => e.or([e("id", "=", company), e("base_id", "=", company)]));

export async function updateCompany(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(["owner"]);
  const input = (id === company.id ? companySchema : issuerSchema).safeParse(Object.fromEntries(form));
  if (!z.uuid().safeParse(id).success || !input.success) return { error: "invalid" };
  try {
    const saved = await db((q) => editable(q, company.id, id).set(input.data).returning("id").execute());
    if (!saved.length) return { error: "forbidden" };
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export type InvitationState = FormState & { link?: string };

export async function createInvitation(_: InvitationState, form: FormData): Promise<InvitationState> {
  const { db, company, user } = await requireCompany(["owner"]);
  const input = invitationSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const token = randomBytes(32).toString("base64url");
  const invitation = {
    company_id: company.id,
    role: input.data.role,
    label: input.data.label,
    token_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    created_by: user.id,
  };
  try {
    await db((q) => q.insertInto("invitations").values(invitation).execute());
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/settings/team");
  // The only moment the token is visible. The database keeps its hash.
  return { ok: true, link: `${env.appUrl}/invite/${token}` };
}

export async function revokeInvitation(form: FormData) {
  const { db, company } = await requireCompany(["owner"]);
  const id = z.uuid().parse(form.get("id"));
  await db((q) =>
    q
      .updateTable("invitations")
      .set({ revoked_at: new Date().toISOString() })
      .where("id", "=", id)
      .where("company_id", "=", company.id)
      .execute(),
  );
  revalidatePath("/settings/team");
}

async function setMember(id: string, role: Role | null): Promise<FormState> {
  const { db, company } = await requireCompany(["owner"]);
  try {
    // role null removes the person
    await db((q) => sql`select update_member(${company.id}, ${id}, ${role})`.execute(q));
  } catch (error) {
    return { error: errorCode(error) };
  }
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
  const user = await getUser();
  if (!user) redirect("/login");
  const token = String(form.get("token") ?? "");
  let id: string;
  try {
    id = await asUser(user.id, async (db) => {
      const { rows } = await sql<{ id: string }>`select accept_invitation(${token}) as id`.execute(db);
      return rows[0].id;
    });
  } catch (error) {
    return { error: errorCode(error) };
  }
  await remember(COMPANY_COOKIE, id);
  redirect("/");
}

export async function setLocale(form: FormData) {
  const locale = z.enum(locales).parse(form.get("locale"));
  await remember(LOCALE_COOKIE, locale);
  revalidatePath("/", "layout");
}

/** The database checks the size and that it is a PNG. The previous logo stays for documents sent with it. */
export async function setLogo(id: string, png: string | null): Promise<FormState> {
  const { db, company } = await requireCompany(["owner"]);
  const input = z.base64().max(410_000).nullable().safeParse(png);
  if (!input.success || !z.uuid().safeParse(id).success) return { error: "bad_image" };
  try {
    await db(async (q) => {
      const logo = input.data
        ? await q.insertInto("company_logos").values({ company_id: id, png: Buffer.from(input.data, "base64") }).returning("id").executeTakeFirstOrThrow()
        : null;
      await editable(q, company.id, id).set({ logo_id: logo?.id ?? null }).returning("id").executeTakeFirstOrThrow();
    });
  } catch {
    return { error: "bad_image" };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
