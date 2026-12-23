import { sql } from "kysely";
import pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import type { MemberRole } from "@/lib/database.types";
import { accept, authPool, duplicates, invite, join, list, newCompany, newUser, phone, rows, run, saveCustomer, value } from "./helpers";

const TABLES = ["companies", "memberships", "invitations", "customers", "customer_contacts", "addresses", "activity_events"] as const;

let ownerA: string, ownerB: string, office: string, technician: string;
let companyA: string, companyB: string, customerA: string;

const all = (user: string | null, table: string) => rows(user, sql`select * from ${sql.table(table)}`);
const setRole = (user: string, company: string, member: string, role: MemberRole | null) =>
  value(user, sql`select update_member(${company}, ${member}, ${role}) as value`);
const memberId = async (user: string, company: string, whose: string) =>
  (await run(user, (db) => db.selectFrom("memberships").select("id").where("company_id", "=", company).where("user_id", "=", whose).executeTakeFirstOrThrow())).data!.id;

beforeAll(async () => {
  [ownerA, ownerB] = await Promise.all([newUser("Owner A"), newUser("Owner B")]);
  [companyA, companyB] = await Promise.all([newCompany(ownerA, "Company A"), newCompany(ownerB, "Company B")]);
  [office, technician] = await Promise.all([
    join(ownerA, companyA, "office", "Office A"),
    join(ownerA, companyA, "technician", "Tech A"),
  ]);
  const saved = await saveCustomer(ownerA, companyA, {
    first_name: "Test", last_name: "Person", contacts: [phone("(323) 555-0100")], addresses: [{ street: "1 Test St", zip: "90001" }],
  });
  if (saved.error) throw saved.error;
  customerA = saved.data;
}, 60_000);

describe("two companies", () => {
  it.each(TABLES)("the owner of B reads nothing of A in %s", async (table) => {
    const column = table === "companies" ? "id" : "company_id";
    const ofA = (user: string) => rows(user, sql`select * from ${sql.table(table)} where ${sql.ref(column)} = ${companyA}`);
    expect((await ofA(ownerA)).data!.length).toBeGreaterThan(0);
    expect(await ofA(ownerB)).toEqual({ data: [], error: null });
  });

  it("the owner of B cannot change A", async () => {
    expect((await rows(ownerB, sql`update customers set first_name = 'X' where id = ${customerA} returning id`)).data).toEqual([]);
    expect((await rows(ownerB, sql`update companies set name = 'X' where id = ${companyA} returning id`)).data).toEqual([]);
    expect((await saveCustomer(ownerB, companyA, { first_name: "X" })).error?.code).toBe("42501");
    expect((await saveCustomer(ownerB, companyB, { first_name: "X" }, customerA)).error?.message).toBe("not_found");
    expect((await invite(ownerB, companyA, "office")).error?.code).toBe("42501");
  });

  it("list and duplicate search answer nothing about A", async () => {
    expect((await list(ownerB, companyA)).data).toEqual([]);
    expect((await duplicates(ownerB, companyA, { contacts: [phone("3235550100")] })).data).toEqual([]);
  });

  it("rows of two companies cannot be linked", async () => {
    const contact = await rows(ownerB, sql`insert into customer_contacts (company_id, customer_id, type, value) values (${companyB}, ${customerA}, 'phone', '3235550199')`);
    expect(contact.error?.code).toBe("23503");
    const payer = await saveCustomer(ownerB, companyB, { first_name: "X", bills_to_customer_id: customerA });
    expect(payer.error?.code).toBe("23503");
  });

  it("a customer cannot be moved to another company, even by the owner of both", async () => {
    const second = await newCompany(ownerA, "Company A2");
    expect((await rows(ownerA, sql`update customers set company_id = ${second} where id = ${customerA}`)).error).not.toBeNull();
  });

  it("someone who is not signed in reads nothing", async () => {
    for (const table of TABLES) expect((await all(null, table)).error?.code, table).toBe("42501");
    expect((await list(null, companyA)).error?.code).toBe("42501");
  });
});

describe("database logins", () => {
  it("the site's login reads nothing until a person is chosen, and never sees passwords", async () => {
    const site = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await site.connect();
    try {
      for (const table of [...TABLES.map((name) => `public.${name}`), "auth.users", "auth.account", "auth.session"])
        await expect(site.query(`select * from ${table}`), table).rejects.toMatchObject({ code: "42501" });
      await expect(site.query("set role postgres")).rejects.toMatchObject({ code: "42501" });
    } finally {
      await site.end();
    }
    for (const table of ["auth.users", "auth.account", "auth.session"])
      expect((await all(ownerA, table)).error?.code, table).toBe("42501");
  });

  it("the person does not leak into the next query of the same connection", async () => {
    await run(ownerA, async () => {});
    expect((await value(null, sql`select private.user_id() as value`)).data).toBeNull();
  });

  it("the sign-in login cannot read business data", async () => {
    for (const table of TABLES)
      await expect(authPool.query(`select * from public.${table}`), table).rejects.toMatchObject({ code: "42501" });
  });

  it("attempts are limited, and the count is exact when they come at once", async () => {
    const key = crypto.randomUUID();
    const tries = await Promise.all(Array.from({ length: 5 }, () => authPool.query("select auth.allow_attempt($1, 3, 60) as ok", [key])));
    expect(tries.filter((t) => t.rows[0].ok)).toHaveLength(3);
  });
});

describe("roles", () => {
  it("an employee sees the company, but no customers, history or colleagues", async () => {
    expect((await rows(technician, sql`select id from companies`)).data).toEqual([{ id: companyA }]);
    for (const table of ["customers", "customer_contacts", "addresses", "activity_events", "invitations"])
      expect((await all(technician, table)).data, table).toEqual([]);
    expect((await list(technician, companyA)).data).toEqual([]);
    expect((await rows(technician, sql`select user_id from memberships`)).data).toEqual([{ user_id: technician }]);
    expect((await saveCustomer(technician, companyA, { first_name: "X" })).error?.code).toBe("42501");
  });

  it("an administrator works with customers, but not with the company and the team", async () => {
    expect((await saveCustomer(office, companyA, { first_name: "Office" })).error).toBeNull();
    expect((await rows(office, sql`update companies set name = 'X' where id = ${companyA} returning id`)).data).toEqual([]);
    expect((await all(office, "invitations")).data).toEqual([]);
    expect((await invite(office, companyA, "office")).error?.code).toBe("42501");
    const own = await memberId(office, companyA, office);
    expect((await setRole(office, companyA, own, "owner")).error?.message).toBe("forbidden");
  });

  it("nobody writes memberships or companies directly", async () => {
    expect((await rows(office, sql`update memberships set role = 'owner' where user_id = ${office}`)).error?.code).toBe("42501");
    expect((await rows(ownerB, sql`insert into memberships (company_id, user_id, role) values (${companyA}, ${ownerB}, 'owner')`)).error?.code).toBe("42501");
    expect((await rows(ownerA, sql`update companies set created_by = ${ownerB} where id = ${companyA}`)).error?.code).toBe("42501");
  });

  it("the last owner cannot leave, a removed employee loses access and can return", async () => {
    const owner = await newUser("Solo");
    const company = await newCompany(owner, "Solo");
    const member = await join(owner, company, "office", "Helper");
    const [ownerRow, memberRow] = [await memberId(owner, company, owner), await memberId(owner, company, member)];

    expect((await setRole(owner, company, ownerRow, "office")).error?.message).toBe("last_owner");
    expect((await setRole(owner, company, ownerRow, null)).error?.message).toBe("last_owner");
    expect((await setRole(owner, company, memberRow, null)).error).toBeNull();
    expect((await all(member, "companies")).data).toEqual([]);

    const again = await invite(owner, company, "technician");
    expect((await accept(member, again.token)).error).toBeNull();
    expect((await rows(member, sql`select role from memberships`)).data).toEqual([{ role: "technician" }]);
  });
});

describe("invitations", () => {
  const preview = async (token: string) => (await rows(null, sql`select * from invitation_preview(${token})`)).data;

  it("work once, and not after they expire or are revoked", async () => {
    const [first, second] = await Promise.all([newUser("First"), newUser("Second")]);
    const once = await invite(ownerA, companyA, "technician");
    expect(await preview(once.token)).toEqual([{ company_name: "Company A", role: "technician" }]);
    const race = await Promise.all([first, second].map((u) => accept(u, once.token)));
    expect(race.filter((r) => !r.error)).toHaveLength(1);
    expect(await preview(once.token)).toEqual([]);

    const outsider = await newUser("Outsider");
    const expired = await invite(ownerA, companyA, "office", -1000);
    expect((await accept(outsider, expired.token)).error?.message).toBe("invitation_invalid");
    const revoked = await invite(ownerA, companyA, "office");
    await rows(ownerA, sql`update invitations set revoked_at = now() where company_id = ${companyA} and accepted_at is null`);
    expect((await accept(outsider, revoked.token)).error?.message).toBe("invitation_invalid");
  });

  it("cannot make an owner", async () => {
    expect((await invite(ownerA, companyA, "owner")).error?.code).toBe("23514");
  });
});
