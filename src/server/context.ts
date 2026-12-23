import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { MemberRole } from "@/lib/database.types";
import { asUser, type Db } from "@/lib/db";
import { getAuth } from "./auth";

export type Role = MemberRole;
export const COMPANY_COOKIE = "crm_company";
export const MANAGERS: Role[] = ["owner", "office"];

export const getSession = cache(async () => getAuth().api.getSession({ headers: await headers() }));

/** The signed-in person. Pages and actions learn about them only here, so a temporary password opens none of them. */
export const getUser = cache(async () => {
  const session = await getSession();
  if (!session) return null;
  if (session.user.temporaryPasswordUntil) redirect("/new-password");
  const { id, email, name, twoFactorEnabled } = session.user;
  return { id, email, name, twoFactor: Boolean(twoFactorEnabled) };
});

export const getMyCompanies = cache(async () => {
  const user = await getUser();
  if (!user) return [];
  return asUser(user.id, (db) =>
    db
      .selectFrom("memberships as m")
      .innerJoin("companies as c", "c.id", "m.company_id")
      .select(["m.role", "c.id", "c.name", "c.industry", "c.work_mode", "c.timezone", "c.license_number", "c.warn_limit_cents"])
      .where("m.user_id", "=", user.id)
      .where("m.deleted_at", "is", null)
      .orderBy("m.created_at")
      .execute(),
  );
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
  /** Runs queries as this person, in one transaction. */
  const db = <T>(work: (db: Db) => Promise<T>) => asUser(user.id, work);
  return { user, company, companies, db };
}
