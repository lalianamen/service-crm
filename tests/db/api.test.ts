import { createHash, randomUUID } from "node:crypto";
import { sql } from "kysely";
import { beforeAll, expect, test } from "vitest";
import { asUser } from "@/lib/db";
import { join, newCompany, newUser, phone, rows, run, saveCustomer } from "./helpers";

let owner: string, office: string, technician: string, stranger: string, company: string;
beforeAll(async () => {
  owner = await newUser("Owner");
  company = await newCompany(owner, "Leads");
  office = await join(owner, company, "office", "Office");
  technician = await join(owner, company, "technician", "Technician");
  stranger = await newUser("Stranger");
  await newCompany(stranger, "Other");
});
const lead = (data: object = {}) => ({ company_id: company, name: "Lead", ...data });
const addLead = (user: string, data: object = {}) => run(user, (q) => q.insertInto("leads").values(lead(data)).returningAll().executeTakeFirstOrThrow());
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const addKey = async (user: string, can_write: boolean) => {
  const key = randomUUID();
  const { error } = await run(user, (q) => q.insertInto("api_keys").values({ company_id: company, name: "Site", prefix: "crm_test", key_hash: hash(key), can_write }).execute());
  return { key, error };
};
const open = async (key: string) => (await rows<{ user_id: string; company_id: string }>(null, sql`select * from open_api_key(${hash(key)})`)).data!;

test("leads: the owner and the office, one lead for a repeated request, a known phone finds the customer", async () => {
  const { data: customer } = await saveCustomer(owner, company, { type: "homeowner", first_name: "Known", contacts: [phone("(323) 555-0177")] });
  const request_id = randomUUID();
  const { data } = await addLead(office, { phone: "+1 323 555 0177", request_id });
  expect(data!.customer_id).toBe(customer);
  expect((await addLead(office, { request_id })).error?.code).toBe("23505");
  expect((await addLead(owner, { name: "" })).error?.code).toBe("23514");
  for (const user of [technician, stranger]) {
    expect((await addLead(user)).error?.code).toBe("42501");
    expect((await run(user, (q) => q.selectFrom("leads").selectAll().where("company_id", "=", company).execute())).data).toEqual([]);
  }
});

test("a key belongs to an owner, is never readable and stops working when revoked", async () => {
  expect((await addKey(office, true)).error?.code).toBe("42501");
  const { key } = await addKey(owner, true);
  expect(await open(key)).toMatchObject([{ company_id: company, user_id: owner }]);
  expect((await rows(owner, sql`select key_hash from api_keys`)).error?.code).toBe("42501");
  expect((await run(office, (q) => q.selectFrom("api_keys").select("id").execute())).data).toEqual([]);
  // nobody makes a key in the name of another person
  expect((await rows(owner, sql`insert into api_keys (company_id, name, prefix, key_hash, user_id) values (${company}, 'x', 'crm_', ${hash("x")}, ${office})`)).error?.code).toBe("42501");
  await run(owner, (q) => q.updateTable("api_keys").set({ revoked_at: new Date().toISOString() }).where("company_id", "=", company).execute());
  expect(await open(key)).toEqual([]);
});

test("a key stops with the rights of its owner", async () => {
  const second = await join(owner, company, "office", "Second");
  const role = (name: string) => rows(owner, sql`select update_member(${company}, (select id from memberships where company_id = ${company} and user_id = ${second}), ${name})`);
  await role("owner");
  const { key } = await addKey(second, false);
  expect(await open(key)).toHaveLength(1);
  await role("office");
  expect(await open(key)).toEqual([]);
});

test("a program is named in the history, and a reading one cannot write", async () => {
  const program = { actor: "api" as const, name: "Website", readOnly: false };
  const id = await asUser(owner, (q) => q.insertInto("leads").values(lead()).returning("id").executeTakeFirstOrThrow(), program);
  const { data } = await rows(owner, sql`select actor_type, actor_name from activity_events where entity_id = ${id.id}`);
  expect(data).toEqual([{ actor_type: "api", actor_name: "Website" }]);
  await expect(asUser(owner, (q) => q.insertInto("leads").values(lead()).execute(), { ...program, readOnly: true })).rejects.toMatchObject({ code: "25006" });
});

test("a notice is queued for the chosen events, has no customer data and is taken once", async () => {
  await run(owner, (q) => q.insertInto("webhooks").values({ company_id: company, url: "https://hooks.example.com/x", events: ["lead.created"] }).execute());
  expect((await run(owner, (q) => q.insertInto("webhooks").values({ company_id: company, url: "http://127.0.0.1/", events: ["lead.created"] }).execute())).error?.code).toBe("23514");
  const { data: made } = await addLead(owner, { name: "Secret Name", phone: "3235550188" });
  await run(owner, (q) => q.updateTable("leads").set({ status: "lost" }).where("id", "=", made!.id).execute());
  const take = async () => (await rows<{ id: number; payload: { record: { id: string } } }>(null, sql`select * from take_webhooks()`)).data!.filter((d) => d.payload.record.id === made!.id);
  const [first, second] = await Promise.all([take(), take()]);
  const taken = [...first, ...second];
  expect(taken).toHaveLength(1);
  expect(taken[0].payload).toMatchObject({ type: "lead.created", record: { type: "lead", id: made!.id } });
  expect(JSON.stringify(taken)).not.toMatch(/Secret|0188/);
  await rows(null, sql`select finish_webhook(${taken[0].id}, 200)`);
  expect((await run(office, (q) => q.selectFrom("webhook_deliveries").selectAll().execute())).data).toEqual([]);
  expect((await rows(owner, sql`select * from take_webhooks()`)).error?.code).toBe("42501");
});
