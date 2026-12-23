import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { beforeAll, expect, it } from "vitest";
import { join, newCompany, newUser, rows, value } from "./helpers";

let owner: string, office: string, technician: string, stranger: string, company: string, other: string, issuer: string, member: string;
const add = (user: string, base: string, fields: { issuer?: string; member?: string; kind: string; show?: boolean; ends?: string }) =>
  value<string>(user, sql`insert into credentials (company_id, issuer_id, member_id, kind, paper_number, show_customer, expires_on)
    values (${base}, ${fields.issuer ?? null}, ${fields.member ?? null}, ${fields.kind}, '000111', ${fields.show ?? false}, ${fields.ends ?? null}) returning id as value`);

beforeAll(async () => {
  [owner, stranger] = await Promise.all([newUser("Owner"), newUser("Stranger")]);
  [company, other] = await Promise.all([newCompany(owner, "Papers"), newCompany(stranger, "Other")]);
  [office, technician] = [await join(owner, company, "office", "Office"), await join(owner, company, "technician", "Tech")];
  issuer = (await value<string>(owner, sql`select add_issuer(${company}, 'Second', ${randomUUID()}) as value`)).data!;
  member = (await value<string>(owner, sql`select id as value from memberships where company_id = ${company} and user_id = ${technician}`)).data!;
});

it("the owner and the office keep papers of both companies and of a person, others see nothing", async () => {
  for (const user of [owner, office]) {
    expect((await add(user, company, { issuer: company, kind: "license", show: true })).error).toBeNull();
    expect((await add(user, company, { issuer, kind: "insurance", ends: "2027-01-31" })).error).toBeNull();
    expect((await add(user, company, { member, kind: "certificate" })).error).toBeNull();
  }
  const read = (user: string) => rows(user, sql`select id from credentials where company_id = ${company}`);
  expect((await read(office)).data).toHaveLength(6);
  expect((await read(technician)).data).toEqual([]);
  expect((await read(stranger)).data).toEqual([]);
  expect((await add(technician, company, { issuer: company, kind: "bond" })).error?.code).toBe("42501");
  expect((await add(stranger, company, { issuer: company, kind: "bond" })).error).not.toBeNull();
  expect((await rows(stranger, sql`update credentials set paper_number = 'X' where company_id = ${company} returning id`)).data).toEqual([]);
});

it("a paper belongs to one company or person of the same base, and never moves", async () => {
  expect((await add(stranger, other, { issuer: company, kind: "license" })).error?.message).toBe("not_found");
  expect((await add(stranger, other, { member, kind: "certificate" })).error?.code).toBe("23503");
  expect((await add(owner, company, { issuer: company, member, kind: "license" })).error?.code).toBe("23514");
  expect((await add(owner, company, { issuer: company, kind: "certificate" })).error?.code).toBe("23514");
  expect((await add(owner, company, { member, kind: "certificate", show: true })).error?.code).toBe("23514");
  expect((await rows(owner, sql`update credentials set issuer_id = ${issuer} where company_id = ${company}`)).error?.code).toBe("42501");
  expect((await rows(owner, sql`delete from credentials where company_id = ${company}`)).error?.code).toBe("42501");
});

it("changes are written into the history", async () => {
  const { data: id } = await add(owner, company, { issuer: company, kind: "bond" });
  await rows(owner, sql`update credentials set paper_number = '000222' where id = ${id}`);
  await rows(owner, sql`update credentials set deleted_at = now() where id = ${id}`);
  const events = await rows<{ event_type: string }>(owner, sql`select event_type from activity_events where entity_type = 'credential' and entity_id = ${id} order by id`);
  expect(events.data!.map((e) => e.event_type)).toEqual(["created", "updated", "deleted"]);
});
