import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { join, newCompany, newUser, phone, rows, saveCustomer, value } from "./helpers";

let owner: string, tech: string, otherTech: string, stranger: string, company: string, foreign: string, customer: string;
beforeAll(async () => {
  [owner, stranger] = await Promise.all([newUser("Olga Test"), newUser("Stranger")]);
  company = await newCompany(owner, "Second Inc");
  foreign = await newCompany(stranger, "Foreign Inc");
  tech = await join(owner, company, "technician", "Tech");
  otherTech = await join(owner, company, "technician", "Other");
  customer = (await saveCustomer(owner, company, { first_name: "Anna", contacts: [phone("323-555-0100")] })).data!;
}, 30_000);

const newJob = async (data: object = {}) => {
  const json = JSON.stringify({ customer_id: customer, work_mode: "field", discount_type: "amount", discount_value: 0, tax_rate: 0, subtotal_cents: 0, discount_cents: 0, tax_cents: 0, total_cents: 0, assignees: [], items: [], ...data });
  const { data: id, error } = await value<string>(owner, sql`select save_job(${company}, null, ${randomUUID()}, ${json}) as value`);
  if (error) throw error;
  return id;
};

describe("files of a job", () => {
  const add = (user: string, job: string, inCompany = company) => {
    const id = randomUUID();
    return rows(user, sql`insert into job_files (id, company_id, job_id, stage, name, content_type, size_bytes)
      values (${id}, ${inCompany}, ${job}, 'before', 'photo.jpg', 'image/jpeg', 1000) returning id`).then((r) => ({ ...r, id }));
  };
  const see = async (user: string | null) => ((await rows<{ id: string }>(user, sql`select id from job_files`)).data ?? []).map((r) => r.id);

  it("a technician adds and removes only their own files of their own jobs", async () => {
    const mine = await newJob({ assignees: [tech] });
    const other = await newJob({ assignees: [otherTech] });
    const byOwner = await add(owner, mine);
    const byTech = await add(tech, mine);
    expect(byTech.error).toBeNull();
    expect((await add(tech, other)).error).not.toBeNull();
    expect((await see(tech)).toSorted()).toEqual([byOwner.id, byTech.id].toSorted());
    expect(await see(otherTech)).toEqual([]);

    await rows(tech, sql`update job_files set deleted_at = now()`);
    const { data } = await rows(owner, sql`select id from job_files where job_id = ${mine} and deleted_at is null`);
    expect(data).toEqual([{ id: byOwner.id }]);
    // moving a file to another job or company is not possible at all
    expect((await rows(owner, sql`update job_files set job_id = ${other}`)).error).not.toBeNull();
  });

  it("another company neither sees nor adds files, and the history remembers only files that arrived", async () => {
    const job = await newJob();
    const { id } = await add(owner, job);
    expect(await see(stranger)).toEqual([]);
    expect(await see(null)).toEqual([]);
    expect((await add(stranger, job)).error).not.toBeNull();
    expect((await add(stranger, job, foreign)).error).not.toBeNull();
    const events = async () => (await rows(owner, sql`select event_type from activity_events where entity_id = ${job} and event_type like 'file%' order by id`)).data;
    expect(await events()).toEqual([]);
    await rows(owner, sql`update job_files set ready = true where id = ${id}`);
    await rows(owner, sql`update job_files set deleted_at = now() where id = ${id}`);
    expect(await events()).toEqual([{ event_type: "file_created" }, { event_type: "file_deleted" }]);
  });
});

it("templates, saved filters and merging are closed to a technician and to strangers", async () => {
  await rows(owner, sql`insert into job_templates (company_id, name, items) values (${company}, 'Tune up', '[]')`);
  await rows(owner, sql`insert into saved_views (company_id, name, query) values (${company}, 'Big', 'min=100')`);
  for (const user of [tech, stranger])
    for (const table of ["job_templates", "saved_views", "customer_assets"])
      expect((await rows(user, sql`select * from ${sql.table(table)}`)).data, table).toEqual([]);
  expect((await rows(tech, sql`insert into job_templates (company_id, name, items) values (${company}, 'X', '[]')`)).error).not.toBeNull();
  const { data: second } = await saveCustomer(owner, company, { first_name: "Second" });
  for (const user of [tech, stranger])
    expect((await rows(user, sql`select merge_customers(${company}, ${customer}, ${second})`)).error?.message).toBe("not_found");
  expect((await rows(tech, sql`select * from list_jobs(${company}, '{}', 100, 0)`)).data!.every((j) => j.customer === "Anna")).toBe(true);
});

it("merging keeps everything once and hides the second card", async () => {
  const card = (name: string, street: string, extra = "") =>
    saveCustomer(owner, company, {
      first_name: name, contacts: [phone("(747) 555-0111"), ...(extra ? [phone(extra, false)] : [])],
      addresses: [{ street, zip: "91204", is_office: true }, { street: "1 Same St", zip: "91204" }],
    }).then((r) => r.data!);
  const [keep, remove] = [await card("Keep", "2 First St"), await card("Remove", "3 Second St", "747-555-0112")];
  await rows(owner, sql`update customers set do_not_service = true where id = ${remove}`);
  const job = (await rows<{ id: string }>(owner, sql`select id from jobs limit 1`)).data![0].id;
  await rows(owner, sql`update jobs set customer_id = ${remove} where id = ${job}`);
  await rows(owner, sql`insert into customer_assets (company_id, customer_id, name) values (${company}, ${remove}, 'Roof unit')`);

  expect((await rows(owner, sql`select merge_customers(${company}, ${keep}, ${remove})`)).error).toBeNull();
  const of = async (table: string, column: string) =>
    (await rows<Record<string, string>>(owner, sql`select ${sql.ref(column)} from ${sql.table(table)} where customer_id = ${keep} and deleted_at is null order by 1`)).data!.map((r) => r[column]);
  expect(await of("customer_contacts", "value")).toEqual(["(747) 555-0111", "747-555-0112"]);
  expect(await of("addresses", "street")).toEqual(["1 Same St", "2 First St", "3 Second St"]);
  expect(await of("customer_assets", "name")).toEqual(["Roof unit"]);
  expect(await of("jobs", "id")).toEqual([job]);
  const { data } = await rows(owner, sql`select (select count(*)::int from addresses where customer_id = ${keep} and is_office and deleted_at is null) as offices,
    k.do_not_service, r.deleted_at is not null as hidden, r.merged_into = k.id as linked from customers k, customers r where k.id = ${keep} and r.id = ${remove}`);
  expect(data).toEqual([{ offices: 1, do_not_service: true, hidden: true, linked: true }]);
  expect((await rows(owner, sql`select merge_customers(${company}, ${keep}, ${remove})`)).error?.message).toBe("not_found");
  // found by the phone that came from the hidden card
  expect((await rows(owner, sql`select id from list_customers(${company}, '7475550112')`)).data).toEqual([{ id: keep }]);
});

describe("price list", () => {
  const load = (user: string, list: object[], kind = "material") =>
    rows<{ added: number; updated: number }>(user, sql`select * from import_prices(${company}, ${kind}, ${JSON.stringify(list.map((r, n) => ({ n, ...r })))})`);
  const items = async () =>
    (await rows(owner, sql`select i.name, i.price_cents, i.code, c.cost_cents, g.name as category from price_items i left join price_item_costs c on c.price_item_id = i.id
      left join price_categories g on g.id = i.category_id where i.company_id = ${company} and i.kind = 'material' order by i.name`)).data;
  const change = (percent: number, round: number, expected: number | null, user = owner) =>
    rows(user, sql`select name, old_cents, new_cents from change_prices(${company}, 'material', null, ${percent}, ${round}, ${expected})`);

  it("a file adds new items, updates known ones and leaves alone what it does not have", async () => {
    expect((await load(owner, [{ name: "Pipe", price_cents: 1000, code: "P1", category: "Copper" }, { name: "Tape", price_cents: null }])).data).toEqual([{ added: 2, updated: 0 }]);
    expect((await load(owner, [{ name: "pipe", cost_cents: 400, category: "copper" }, { name: "Glue", price_cents: 333 }])).data).toEqual([{ added: 1, updated: 1 }]);
    expect(await items()).toEqual([
      { name: "Glue", price_cents: 333, code: "", cost_cents: null, category: null },
      { name: "Pipe", price_cents: 1000, code: "P1", cost_cents: 400, category: "Copper" },
      { name: "Tape", price_cents: null, code: "", cost_cents: null, category: null },
    ]);
    expect((await load(tech, [{ name: "Hack", price_cents: 1 }])).error).not.toBeNull();
    expect((await load(stranger, [{ name: "Hack", price_cents: 1 }])).error).not.toBeNull();
  });

  it("many prices change exactly as shown, and only once", async () => {
    const shown = [{ name: "Glue", old_cents: 333, new_cents: 400 }, { name: "Pipe", old_cents: 1000, new_cents: 1100 }];
    expect((await change(10, 100, null)).data).toEqual(shown);
    expect((await items())![1]).toMatchObject({ price_cents: 1000 });
    expect((await change(10, 100, 1333)).data).toEqual(shown);
    expect((await items())!.map((i) => i.price_cents)).toEqual([400, 1100, null]);
    expect((await change(10, 100, 1333)).error?.message).toBe("prices_changed");
    expect((await change(10, 100, null, tech)).data).toEqual([]);
  });
});

it("filters of the job list", async () => {
  const { data: who } = await saveCustomer(owner, company, { first_name: "Filter" });
  const make = async (total_cents: number, completed_at: string, more: object = {}, assignees: string[] = []) => {
    const id = await newJob({ customer_id: who, total_cents, completed_at, assignees });
    for (const [key, v] of Object.entries(more)) await rows(owner, sql`update jobs set ${sql.ref(key)} = ${v} where id = ${id}`);
    return id;
  };
  const small = await make(5000, "2026-02-01T18:00:00Z", { source: "Yelp", tags: ["attic"] }, [tech]);
  const big = await make(90000, "2026-03-01T18:00:00Z", { job_type: "repair", callback_of: small });
  const find = async (filter: object) =>
    (await rows<{ id: string; sum_cents: number }>(owner, sql`select id, sum_cents from list_jobs(${company}, ${JSON.stringify({ customer: who, ...filter })}::jsonb, 25, 0)`)).data!;
  const ids = async (filter: object) => (await find(filter)).map((r) => r.id);
  expect(await ids({})).toEqual([big, small]);
  expect((await find({}))[0].sum_cents).toBe(95000);
  expect(await ids({ min: 10000 })).toEqual([big]);
  expect(await ids({ max: 10000 })).toEqual([small]);
  expect(await ids({ to: "2026-02-15T00:00:00Z" })).toEqual([small]);
  expect(await ids({ from: "2026-02-15T00:00:00Z" })).toEqual([big]);
  expect(await ids({ person: tech })).toEqual([small]);
  expect(await ids({ source: "Yelp" })).toEqual([small]);
  expect(await ids({ tag: "attic" })).toEqual([small]);
  expect(await ids({ type: "repair" })).toEqual([big]);
  expect(await ids({ callback: true })).toEqual([big]);
  expect(await ids({ callback_of: small })).toEqual([big]);
  expect(await ids({ sort: "sum", tab: "completed" })).toEqual([big, small]);
});

describe("suppliers", () => {
  const load = (list: object[]) => rows(owner, sql`select * from import_prices(${company}, 'material', ${JSON.stringify(list.map((r, n) => ({ ...r, n })))})`);
  const offersOf = async (name: string) =>
    (await rows<{ supplier: string; cost_cents: number }>(owner, sql`select s.name as supplier, o.cost_cents from price_item_suppliers o join suppliers s on s.id = o.supplier_id
      join price_items i on i.id = o.price_item_id where i.name = ${name} and i.company_id = ${company} order by s.name`)).data;
  const costOf = async (name: string) =>
    (await value<number>(owner, sql`select c.cost_cents as value from price_item_costs c join price_items i on i.id = c.price_item_id where i.name = ${name} and i.company_id = ${company}`)).data;
  const line = (data: object) => ({ name: "Filter", kind: "material", price_cents: 3000, quantity: 2, ...data });

  it("the cost of an item is always the lowest price among its suppliers", async () => {
    await load([{ name: "Filter", price_cents: 3000, supplier: "North", cost_cents: 1500 }, { name: "filter", supplier: "South", cost_cents: 1200 }]);
    expect(await offersOf("filter")).toEqual([{ supplier: "North", cost_cents: 1500 }, { supplier: "South", cost_cents: 1200 }]);
    expect(await costOf("filter")).toBe(1200);
    // from a job: the same supplier in other letters gets a new price
    await newJob({ items: [line({ supplier: "NORTH", cost_cents: 900, save_to_price: true })] });
    expect(await offersOf("filter")).toEqual([{ supplier: "North", cost_cents: 900 }, { supplier: "South", cost_cents: 1200 }]);
    expect(await costOf("filter")).toBe(900);
    // a cost without a supplier does not hide the known prices
    await load([{ name: "Filter", cost_cents: 5000 }]);
    expect(await costOf("filter")).toBe(900);
    const { data: id } = await value<string>(owner, sql`select id as value from price_items where name = 'filter' and company_id = ${company}`);
    await rows(owner, sql`select set_item_suppliers(${company}, ${id}, '[{"name":"South","cost_cents":1200}]')`);
    expect(await offersOf("filter")).toEqual([{ supplier: "South", cost_cents: 1200 }]);
    expect(await costOf("filter")).toBe(1200);
  });

  it("purchase prices and suppliers are closed to a technician and strangers, picking is not", async () => {
    const job = await newJob({ assignees: [tech], items: [line({ supplier: "South", cost_cents: 1200 }), { name: "Labor", kind: "service", price_cents: 100, quantity: 1, supplier: "South" }] });
    for (const user of [tech, stranger])
      for (const table of ["suppliers", "price_item_suppliers", "line_item_costs"]) expect((await rows(user, sql`select * from ${sql.table(table)}`)).data, table).toEqual([]);
    const lines = (await rows<{ id: string; kind: string; supplier: string }>(tech, sql`select id, kind, supplier from line_items where job_id = ${job} order by position`)).data!;
    expect(lines.map((l) => l.supplier)).toEqual(["South", ""]);
    const pick = (user: string, id: string) => rows(user, sql`select set_item_picked(${id}, true)`);
    expect((await pick(tech, lines[0].id)).error).toBeNull();
    expect((await pick(tech, lines[1].id)).error?.message).toBe("not_found");
    expect((await pick(otherTech, lines[0].id)).error?.message).toBe("not_found");
    expect((await pick(stranger, lines[0].id)).error?.message).toBe("not_found");
    // picking does not fill the history of the job
    expect((await rows(owner, sql`select 1 from activity_events where entity_id = ${job} and event_type = 'item_updated'`)).data).toEqual([]);
  });
});
