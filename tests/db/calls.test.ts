import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { beforeAll, expect, test } from "vitest";
import { join, newCompany, newUser, phone, rows, run, saveCustomer } from "./helpers";

let owner: string, office: string, technician: string, stranger: string, company: string;
const number = `+1323${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
const line = (user: string, data: object = {}) =>
  run(user, (q) => q.insertInto("phone_lines").values({ company_id: company, number, mode: "assistant", ...data }).execute());
beforeAll(async () => {
  owner = await newUser("Owner");
  company = await newCompany(owner, "Calls");
  office = await join(owner, company, "office", "Office");
  technician = await join(owner, company, "technician", "Technician");
  stranger = await newUser("Stranger");
  await newCompany(stranger, "Other");
});
const lead = (sid: string) => rows<{ id: string | null }>(null, sql`select call_lead(${sid}, 'Bob', '500 Test Ave', 'No cooling') as id`);
const calls = async (user: string | null) => (await run(user, (q) => q.selectFrom("calls").selectAll().execute())).data ?? [];

test("a number belongs to one company and is set by its owner", async () => {
  expect((await line(office)).error?.code).toBe("42501");
  expect((await line(owner, { mode: "forward" })).error?.code).toBe("23514");
  expect((await line(owner, { mode: "forward", forward_to: number })).error?.code).toBe("23514");
  expect((await line(owner)).error).toBeNull();
  expect((await line(owner)).error?.code).toBe("23505");
});

test("a call becomes one lead of the right customer and is seen by the owner and the office only", async () => {
  const { data: customer } = await saveCustomer(owner, company, { type: "homeowner", first_name: "Known", contacts: [phone("(323) 555-0188")] });
  const sid = `CA${randomUUID()}`;
  const begin = (to: string) => rows<{ call: { caller: string } | null }>(null, sql`select call_begin(${sid}, ${to}, '+13235550188') as call`);
  expect((await begin("+13230000000")).data![0].call).toBeNull();
  expect((await begin(number)).data![0].call).toMatchObject({ caller: "+13235550188", mode: "assistant", turns: [] });
  await begin(number);
  const id = (await lead(sid)).data![0].id;
  expect(id).toBeTruthy();
  expect((await lead(sid)).data![0].id).toBeNull();
  expect(await calls(office)).toMatchObject([{ customer_id: customer, lead_id: id, caller: "+13235550188" }]);
  const { data } = await run(owner, (q) => q.selectFrom("leads").selectAll().execute());
  expect(data).toMatchObject([{ id, name: "Bob", source: "Phone", customer_id: customer }]);
  for (const user of [technician, stranger, null]) expect(await calls(user)).toEqual([]);
  expect((await run(owner, (q) => q.updateTable("calls").set({ caller: "x" }).execute())).error?.code).toBe("42501");
});
