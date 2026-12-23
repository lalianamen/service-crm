import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { expect, it } from "vitest";
import { join, newCompany, newUser, rows, saveCustomer } from "./helpers";

it("the schedule shows a technician only their own visits, and nothing to a stranger", async () => {
  const [owner, stranger] = await Promise.all([newUser("Owner"), newUser("Stranger")]);
  const company = await newCompany(owner, "Schedule Inc");
  await newCompany(stranger, "Other Inc");
  const tech = await join(owner, company, "technician", "Tech");
  const { data: customer } = await saveCustomer(owner, company, { first_name: "Anna" });
  const job = async (extra: object) =>
    rows(owner, sql`select save_job(${company}, null, ${randomUUID()}, ${JSON.stringify({ customer_id: customer, work_mode: "field", discount_type: "amount", discount_value: 0, tax_rate: 0, subtotal_cents: 0, discount_cents: 0, tax_cents: 0, total_cents: 0, assignees: [], items: [], ...extra })})`);
  await job({ title: "own", scheduled_start: "2027-03-10T18:00Z", scheduled_end: "2027-03-10T20:00Z", assignees: [tech] });
  await job({ title: "other", scheduled_start: "2027-03-10T19:00Z" });
  await job({ title: "done before", completed_at: "2026-03-10T19:00Z" });
  await job({ title: "no date" });
  const list = async (user: string, from: string) =>
    (await rows<{ title: string }>(user, sql`select title from list_schedule(${company}, ${from}, ${from}::timestamptz + interval '1 day')`)).data!.map((r) => r.title);
  expect(await list(owner, "2027-03-10T08:00Z")).toEqual(["own", "other"]);
  expect(await list(owner, "2026-03-10T08:00Z")).toEqual(["done before"]);
  expect(await list(tech, "2027-03-10T08:00Z")).toEqual(["own"]);
  expect(await list(stranger, "2027-03-10T08:00Z")).toEqual([]);
  // the time of a job is changed by the owner and the office only
  await rows(tech, sql`update jobs set scheduled_start = null where company_id = ${company}`);
  expect(await list(owner, "2027-03-10T08:00Z")).toEqual(["own", "other"]);
});
