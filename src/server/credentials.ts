import "server-only";
import { notFound } from "next/navigation";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { REMIND_DAYS, type CredentialKind } from "@/schemas/credential";
import { MANAGERS, requireCompany } from "./context";
import { getIssuers } from "./documents";
import { addDays, todayIn } from "./invoices";

const of = (q: Db, companyId: string) => q.selectFrom("credentials").where("company_id", "=", companyId).where("deleted_at", "is", null);
const typed = <T extends { kind: string }>(row: T) => ({ ...row, kind: row.kind as CredentialKind });

/** Papers of every company of this base, and certificates of everybody who works in it. */
export async function getCredentials() {
  const { db, company } = await requireCompany(MANAGERS);
  const { rows, issuers, people } = await db(async (q) => ({
    rows: (await of(q, company.id).selectAll().orderBy("created_at").execute()).map(typed),
    issuers: await q
      .selectFrom("companies").select(["id", "name"])
      .where((e) => e.or([e("id", "=", company.id), e("base_id", "=", company.id)]))
      .orderBy((e) => e("base_id", "is not", null)).orderBy("created_at").execute(),
    people: await q
      .selectFrom("memberships").select(["id", "display_name", "email"])
      .where("company_id", "=", company.id).where("deleted_at", "is", null)
      .orderBy("created_at").execute(),
  }));
  const today = todayIn(company.timezone);
  const owners = [
    ...issuers.map((c) => ({ id: c.id, name: c.name, person: false })),
    ...people.map((p) => ({ id: p.id, name: p.display_name || p.email, person: true })),
  ];
  return {
    today, soon: addDays(today, REMIND_DAYS),
    owners: owners.map((o) => ({ ...o, credentials: rows.filter((r) => (r.issuer_id ?? r.member_id) === o.id) })),
  };
}
export type Credential = Awaited<ReturnType<typeof getCredentials>>["owners"][number]["credentials"][number];

/** What has ended or ends soon, the first to end first. People who left are not counted. */
export async function getExpiring() {
  const { owners, today, soon } = await getCredentials();
  return owners
    .flatMap((o) => o.credentials.map((c) => ({ ...c, owner: o.name, ended: c.expires_on !== null && c.expires_on < today })))
    .filter((c) => c.expires_on && c.expires_on <= soon)
    .sort((a, b) => a.expires_on!.localeCompare(b.expires_on!));
}

export async function getCredential(id: string) {
  const { db, company } = await requireCompany(MANAGERS);
  if (!z.uuid().safeParse(id).success) notFound();
  const row = await db((q) => of(q, company.id).selectAll().where("id", "=", id).executeTakeFirst());
  return row ? typed(row) : notFound();
}

/** A license with a number, of this company. Printed for customers or not. */
export async function hasLicense(issuerId: string) {
  const { db } = await requireCompany(MANAGERS);
  // another own company may be a base of its own, so the issuer is what is looked for
  if (!(await getIssuers()).some((i) => i.id === issuerId)) return false;
  const row = await db((q) =>
    q.selectFrom("credentials").select("id").where("issuer_id", "=", issuerId).where("kind", "=", "license").where("paper_number", "<>", "").where("deleted_at", "is", null).limit(1).executeTakeFirst(),
  );
  return Boolean(row);
}
