import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { join, newCompany, newUser, phone, rows, saveCustomer, value } from "./helpers";

let owner: string, office: string, tech: string, otherTech: string, stranger: string;
let company: string, foreignCompany: string, customer: string;
beforeAll(async () => {
  [owner, stranger] = await Promise.all([newUser("Olga Test"), newUser("Stranger")]);
  company = await newCompany(owner, "Jobs Inc");
  foreignCompany = await newCompany(stranger, "Other Inc");
  office = await join(owner, company, "office", "Office");
  tech = await join(owner, company, "technician", "Tech");
  otherTech = await join(owner, company, "technician", "Other Tech");
  customer = (await saveCustomer(owner, company, { first_name: "Anna", email: "", contacts: [phone("323-555-0100")] })).data!;
}, 30_000);

type Line = { id?: string | null; name: string; kind?: string; price_cents?: number; quantity?: number; cost_cents?: number | null; price_item_id?: string | null; save_to_price?: boolean; children?: Line[] };
const full = (l: Line): object => ({ id: null, kind: "service", quantity: 1, price_cents: 0, ...l, children: (l.children ?? []).map((c) => full({ kind: l.kind ?? "service", ...c })) });
const jobData = ({ items = [], ...data }: Record<string, unknown> & { items?: Line[] } = {}) => {
  const total = items.reduce((sum, i) => sum + (i.price_cents ?? 0) * (i.quantity ?? 1), 0);
  return JSON.stringify({
    customer_id: customer, work_mode: "field", discount_type: "amount", discount_value: 0, tax_rate: 0,
    subtotal_cents: total, discount_cents: 0, tax_cents: 0, total_cents: total, assignees: [], ...data, items: items.map(full),
  });
};
const save = (user: string, data: Parameters<typeof jobData>[0] = {}, id: string | null = null, request: string = randomUUID(), inCompany = company) =>
  value<string>(user, sql`select save_job(${inCompany}, ${id}, ${request}, ${jobData(data)}) as value`);
const made = async (data: Parameters<typeof jobData>[0] = {}) => {
  const { data: id, error } = await save(owner, data);
  if (error) throw error;
  return id;
};
const job = async (id: string) => (await rows(owner, sql`select * from jobs where id = ${id}`)).data![0];
const lines = async (id: string) =>
  (await rows<{ id: string; name: string; kind: string; price_item_id: string | null }>(
    owner, sql`select id, name, kind, price_item_id from line_items where job_id = ${id} and deleted_at is null order by position`,
  )).data!;
const step = (user: string, id: string, status: string | null, at?: string) =>
  value(user, sql`select set_job_status(${id}, ${status}, ${at ?? null}) as value`);
const price = async (name: string) =>
  (await rows<{ id: string; kind: string; price_cents: number | null; cost: number | null }>(
    owner, sql`select i.id, i.kind, i.price_cents, c.cost_cents as cost from price_items i left join price_item_costs c on c.price_item_id = i.id
      where i.company_id = ${company} and i.name = ${name} and i.deleted_at is null`,
  )).data!;

describe("saving a job", () => {
  it("numbers go one after another, a repeated request makes one job", async () => {
    const request = randomUUID();
    const same = await Promise.all([1, 2, 3].map(() => save(owner, {}, null, request)));
    expect(same.map((r) => r.error)).toEqual([null, null, null]);
    expect(new Set(same.map((r) => r.data)).size).toBe(1);
    const many = await Promise.all([1, 2, 3, 4].map(() => made()));
    const numbers = (await Promise.all(many.map(job))).map((j) => j.number);
    expect(new Set(numbers).size).toBe(4);
  });

  it("a new item of each kind goes to its own section of the price list", async () => {
    const id = await made({ items: [
      { name: "Test cleaning", kind: "service", price_cents: 12000, cost_cents: 3000, save_to_price: true },
      { name: "Test condenser", kind: "equipment", price_cents: 250000, save_to_price: true },
      { name: "Test pipe", kind: "material", price_cents: 500, save_to_price: true },
      { name: "Test one-time", kind: "service", price_cents: 100 },
    ] });
    expect((await price("Test cleaning"))[0]).toMatchObject({ kind: "service", price_cents: 12000, cost: 3000 });
    expect((await price("Test condenser"))[0]).toMatchObject({ kind: "equipment", price_cents: 250000 });
    expect((await price("Test pipe"))[0]).toMatchObject({ kind: "material", price_cents: 500 });
    expect(await price("Test one-time")).toHaveLength(0);
    expect((await lines(id)).map((l) => l.price_item_id !== null)).toEqual([true, true, true, false]);

    // the same name again updates the price, a job made earlier keeps its own
    await made({ items: [{ name: "test CLEANING", kind: "service", price_cents: 15000, save_to_price: true }] });
    const now = await price("Test cleaning");
    expect(now).toHaveLength(1);
    expect(now[0]).toMatchObject({ price_cents: 15000, cost: 3000 });
    expect((await rows(owner, sql`select price_cents from line_items where job_id = ${id} and name = 'Test cleaning'`)).data).toEqual([{ price_cents: 12000 }]);
  });

  it("editing keeps, changes and removes lines, and the history tells it exactly", async () => {
    const id = await made({ items: [
      { name: "Replace capacitor", price_cents: 18000, children: [{ name: "Check wiring" }] }, { name: "Extra", price_cents: 100 },
    ] });
    const [first, child] = await lines(id);
    const updated_at = (await job(id)).updated_at;
    const edited = await save(owner, { updated_at, items: [
      { id: first.id, name: "Replace capacitor", price_cents: 22000, children: [{ id: child.id, name: "Check wiring" }] },
    ] }, id);
    expect(edited.error).toBeNull();
    expect((await lines(id)).map((l) => l.id)).toEqual([first.id, child.id]);
    const { data: events } = await rows(owner, sql`select event_type, data from activity_events where entity_id = ${id} order by id`);
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ event_type: "item_updated", data: expect.objectContaining({ label: "Replace capacitor", changes: { price_cents: { from: 18000, to: 22000 } } }) }),
      expect.objectContaining({ event_type: "item_deleted", data: expect.objectContaining({ label: "Extra" }) }),
      expect.objectContaining({ event_type: "updated", data: expect.objectContaining({ changes: { total_cents: { from: 18100, to: 22000 } } }) }),
    ]));
    // someone else had it open: the second save does not silently win
    expect((await save(office, { updated_at }, id)).error?.message).toBe("job_changed");
  });

  it("refuses a customer who must not be served, but lets their old job be corrected", async () => {
    const { data: bad } = await saveCustomer(owner, company, { first_name: "Trouble" });
    const old = await made({ customer_id: bad });
    await rows(owner, sql`update customers set do_not_service = true where id = ${bad}`);
    expect((await save(owner, { customer_id: bad })).error?.message).toBe("do_not_service");
    expect((await save(owner, { customer_id: bad, updated_at: (await job(old)).updated_at }, old)).error).toBeNull();
  });

  it("the first place of a homeowner goes to their card, places of a business stay in its jobs", async () => {
    const saved = async (type: string) => {
      const { data: id } = await saveCustomer(owner, company, { type, first_name: "Place", company_name: type === "business" ? "Place LLC" : "" });
      await made({ customer_id: id, street: "1 Test St", city: "Glendale" });
      await made({ customer_id: id, street: "2 Test St" });
      return (await rows(owner, sql`select street from addresses where customer_id = ${id}`)).data;
    };
    expect(await saved("homeowner")).toEqual([{ street: "1 Test St" }]);
    expect(await saved("business")).toEqual([]);
  });
});

describe("steps", () => {
  it("go forward, may be skipped, and the last one can be taken back", async () => {
    const id = await made({ scheduled_start: "2026-01-05T17:00:00Z" });
    expect((await job(id)).status).toBe("scheduled");
    await step(owner, id, "on_my_way");
    expect((await step(owner, id, "completed")).error).toBeNull();
    expect(await job(id)).toMatchObject({ status: "completed", started_at: null });
    expect((await step(owner, id, "in_progress")).error?.message).toBe("bad_step");
    await step(owner, id, null);
    expect(await job(id)).toMatchObject({ status: "on_my_way", completed_at: null });
    await step(owner, id, "canceled");
    await step(owner, id, null);
    expect((await job(id)).status).toBe("on_my_way");
  });

  it("a job finished earlier keeps both dates", async () => {
    const id = await made();
    expect((await step(owner, id, "completed", new Date(Date.now() + 3_600_000).toISOString())).error?.message).toBe("bad_date");
    await step(owner, id, "completed", "2026-01-02T20:00:00.000Z");
    const saved = await job(id);
    expect(new Date(saved.completed_at as string).toISOString()).toBe("2026-01-02T20:00:00.000Z");
    const { data } = await rows(owner, sql`select created_at from activity_events where entity_id = ${id} order by id desc limit 1`);
    expect(Date.now() - new Date(data![0].created_at as string).getTime()).toBeLessThan(60_000);
  });
});

describe("access", () => {
  let mine: string, notMine: string;
  beforeAll(async () => {
    const items = [{ name: "Secret cost", price_cents: 10000, cost_cents: 4321, save_to_price: true }];
    mine = await made({ assignees: [tech], items, street: "9 Test Way" });
    notMine = await made({ assignees: [otherTech], items });
  });

  it("a technician sees only their own jobs, and never a cost, the price list or the history", async () => {
    expect((await rows(tech, sql`select id from jobs`)).data).toEqual([{ id: mine }]);
    expect((await rows(tech, sql`select distinct job_id from line_items`)).data).toEqual([{ job_id: mine }]);
    expect((await rows(tech, sql`select id from my_jobs(${company})`)).data).toEqual([{ id: mine }]);
    for (const table of ["line_item_costs", "price_item_costs", "price_items", "price_categories", "activity_events", "customers"])
      expect((await rows(tech, sql`select * from ${sql.table(table)}`)).data, table).toEqual([]);
    expect((await rows(tech, sql`select * from job_customer(${mine})`)).data).toEqual([{ name: "Anna", phones: ["323-555-0100"] }]);
    expect((await rows(tech, sql`select * from job_customer(${notMine})`)).data).toEqual([]);
    expect((await rows(tech, sql`select * from document_counters`)).error).not.toBeNull();
  });

  it("a technician moves only their own job, and cannot cancel or rewrite it", async () => {
    expect((await step(tech, mine, "on_my_way")).error).toBeNull();
    expect((await step(tech, notMine, "on_my_way")).error?.message).toBe("not_found");
    expect((await step(tech, mine, "canceled")).error?.message).toBe("forbidden");
    expect((await save(tech, { updated_at: (await job(mine)).updated_at }, mine)).error).not.toBeNull();
    expect((await save(tech)).error).not.toBeNull();
    await rows(tech, sql`update jobs set total_cents = 1, status = 'completed' where id = ${mine}`);
    await rows(tech, sql`update line_items set price_cents = 1 where job_id = ${mine}`);
    expect(await job(mine)).toMatchObject({ status: "on_my_way", total_cents: 10000 });
  });

  it("a job taken away is gone for the technician", async () => {
    const id = await made({ assignees: [tech] });
    expect((await step(tech, id, "in_progress")).error).toBeNull();
    expect((await save(owner, { updated_at: (await job(id)).updated_at, assignees: [] }, id)).error).toBeNull();
    expect((await rows(tech, sql`select id from jobs where id = ${id}`)).data).toEqual([]);
    expect((await step(tech, id, "completed")).error?.message).toBe("not_found");
  });

  it("another company sees and changes nothing", async () => {
    for (const table of ["jobs", "line_items", "line_item_costs", "price_items", "price_item_costs", "job_assignees"])
      expect((await rows(stranger, sql`select * from ${sql.table(table)}`)).data, table).toEqual([]);
    expect((await rows(stranger, sql`select * from list_jobs(${company})`)).data).toEqual([]);
    expect((await rows(stranger, sql`select * from job_customer(${mine})`)).data).toEqual([]);
    expect((await step(stranger, mine, "completed")).error?.message).toBe("not_found");
    expect((await save(stranger)).error).not.toBeNull();
    // a foreign customer or price item in one's own job
    expect((await save(stranger, {}, null, randomUUID(), foreignCompany)).error?.message).toBe("not_found");
    const { data: own } = await saveCustomer(stranger, foreignCompany, { first_name: "Own" });
    const [item] = await price("Secret cost");
    const stolen = await save(stranger, { customer_id: own, items: [{ name: "x", price_item_id: item.id, save_to_price: true, price_cents: 1 }] }, null, randomUUID(), foreignCompany);
    expect(stolen.error).not.toBeNull();
    expect((await price("Secret cost"))[0].price_cents).toBe(10000);
    // and without signing in
    expect((await rows(null, sql`select * from jobs`)).data ?? []).toEqual([]);
  });
});

it("the list finds by number, customer, phone and address", async () => {
  const { data: who } = await saveCustomer(owner, company, { first_name: "Findable", contacts: [phone("747-555-0199")] });
  const id = await made({ customer_id: who, street: "77 Needle Rd", title: "Tune up" });
  const { number } = await job(id);
  const find = async (query: string, tab = "all") =>
    (await rows<{ id: string }>(owner, sql`select id from list_jobs(${company}, ${query}, ${tab})`)).data!.map((r) => r.id);
  for (const query of [`#${number} tune`, "findable", "needle", "7475550199"]) expect(await find(query), query).toEqual([id]);
  expect(await find("needle", "completed")).toEqual([]);
});
