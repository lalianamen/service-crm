import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import type { MemberRole } from "@/lib/database.types";
import { sql } from "kysely";
import { asUser, type Db, type Program } from "@/lib/db";
import { getAuth } from "./auth";
import { deliverWebhooks } from "./webhooks";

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

const companiesOf = (userId: string) =>
  asUser(userId, (db) =>
    db
      .selectFrom("memberships as m")
      .innerJoin("companies as c", "c.id", "m.company_id")
      .select(["m.role", "c.id", "c.name", "c.industry", "c.work_mode", "c.timezone", "c.license_number", "c.warn_limit_cents"])
      .select(sql<boolean>`has_webhooks(c.id)`.as("has_webhooks"))
      .where("m.user_id", "=", userId)
      .where("m.deleted_at", "is", null)
      .orderBy("m.created_at")
      .execute(),
  );
export const getMyCompanies = cache(async () => {
  const user = await getUser();
  return user ? companiesOf(user.id) : [];
});

type Caller = { userId: string; companyId: string; program: Program };
const caller = new AsyncLocalStorage<Caller>();
/** Runs the same actions the screens use for a program with a key: as the owner of the key, in one company. */
export const asProgram = <T>(who: Caller, work: () => Promise<T>) => caller.run(who, work);

/** Once per page. An action may look twice, which costs one small query. */
const tellOthers = cache(() => after(deliverWebhooks));

/**
 * The company the person works in now. The cookie is only a hint: the company must be in the
 * person's own list, which the database builds. Pass roles to close a page or an action to others.
 */
export async function requireCompany(roles?: Role[]) {
  const program = caller.getStore();
  const user = program ? { id: program.userId, email: "", name: program.program.name, twoFactor: false } : await getUser();
  if (!user) redirect("/login");
  const companies = program ? (await companiesOf(user.id)).filter((c) => c.id === program.companyId) : await getMyCompanies();
  const wanted = program ? undefined : (await cookies()).get(COMPANY_COOKIE)?.value;
  const company = companies.find((c) => c.id === wanted) ?? companies[0];
  if (!company) redirect("/welcome");
  if (roles && !roles.includes(company.role)) notFound();
  /** Runs queries as this person, in one transaction. */
  const db = async <T>(work: (db: Db) => Promise<T>) => {
    const result = await asUser(user.id, work, program?.program);
    if (company.has_webhooks && !program?.program.readOnly) tellOthers();
    return result;
  };
  return { user, company, companies, db };
}
