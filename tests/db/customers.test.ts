import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { duplicates, list as listFor, newCompany, newUser, phone, rows, saveCustomer } from "./helpers";

let owner: string, company: string;
beforeAll(async () => {
  owner = await newUser("Olga Test");
  company = await newCompany(owner, "Customers Inc");
}, 30_000);

const list = async (query = "", filter = "all") => {
  const { data, error } = await listFor(owner, company, query, filter);
  if (error) throw error;
  return data;
};

describe("saving", () => {
  it("a repeated request does not create a second customer or company", async () => {
    const request = randomUUID();
    const results = await Promise.all([1, 2, 3].map(() => saveCustomer(owner, company, { first_name: "Once" }, null, request)));
    expect(new Set(results.map((r) => r.data)).size).toBe(1);
    expect(await list("once")).toHaveLength(1);

    const companyRequest = randomUUID();
    const user = await newUser("Double");
    const ids = await Promise.all([newCompany(user, "Twice", companyRequest), newCompany(user, "Twice", companyRequest)]);
    expect(ids[0]).toBe(ids[1]);
  });

  it("only a phone is enough, nothing is not", async () => {
    const saved = await saveCustomer(owner, company, { contacts: [phone("818 555 0111")] });
    expect(saved.error).toBeNull();
    expect((await list("8185550111"))[0]).toMatchObject({ display_name: "Customer", needs_details: true });
    expect((await saveCustomer(owner, company, { source: "Yelp" })).error?.message).toBe("name_company_or_phone_required");
  });

  it("moves the primary mark, removes contacts softly and logs exact changes", async () => {
    const { data: id } = await saveCustomer(owner, company, {
      first_name: "Pavel", contacts: [phone("213-555-0001"), phone("213-555-0002", false)], addresses: [{ street: "5 Oak Ave", zip: "90001" }],
    });
    const before = await rows<{ id: string }>(owner, sql`select id from customer_contacts where customer_id = ${id} order by value`);
    const [one, two] = before.data!;
    const edited = await saveCustomer(owner, company, {
      first_name: "Pavel", last_name: "Test",
      contacts: [{ ...phone("213-555-0001", false), id: one.id }, { ...phone("213-555-0002"), id: two.id }],
    }, id);
    expect(edited.error).toBeNull();
    const primary = await rows(owner, sql`select value from customer_contacts where customer_id = ${id} and is_primary`);
    expect(primary.data).toEqual([{ value: "213-555-0002" }]);

    await saveCustomer(owner, company, { first_name: "Pavel", last_name: "Test", contacts: [{ ...phone("213-555-0002"), id: two.id }] }, id);
    const removed = await rows(owner, sql`select deleted_at from customer_contacts where id = ${one.id}`);
    expect(removed.data![0].deleted_at).not.toBeNull();

    const { data: events } = await rows(owner, sql`select * from activity_events where entity_id = ${id} order by id`);
    expect(events!.map((e) => e.event_type)).toEqual(expect.arrayContaining(["created", "updated", "address_deleted", "contact_deleted"]));
    const update = events!.find((e) => e.event_type === "updated")!;
    expect(update.data).toMatchObject({ changes: { last_name: { from: "", to: "Test" } } });
    expect(update.actor_name).toBe("Olga Test");
  });

  it("a customer has one office, and the mark moves to another address", async () => {
    const { data: id } = await saveCustomer(owner, company, {
      company_name: "Landlord LLC", type: "business",
      addresses: [{ street: "1 Office Plaza", is_office: true }, { street: "2 Job St" }],
    });
    const saved = async () =>
      (await rows<{ id: string; street: string; is_office: boolean }>(
        owner, sql`select id, street, is_office from addresses where customer_id = ${id} and deleted_at is null order by street`,
      )).data!;
    const [one, two] = await saved();
    expect([one.is_office, two.is_office]).toEqual([true, false]);
    // the new office comes first in the list, while the old one still has the mark
    const moved = await saveCustomer(owner, company, {
      company_name: "Landlord LLC", type: "business", addresses: [{ ...two, is_office: true }, { ...one, is_office: false }],
    }, id);
    expect(moved.error).toBeNull();
    expect((await saved()).map((x) => x.is_office)).toEqual([false, true]);
    const second = await saveCustomer(owner, company, {
      company_name: "Two offices", addresses: [{ street: "1 A St", is_office: true }, { street: "2 B St", is_office: true }],
    });
    expect(second.error?.code).toBe("23505");
  });

  it("saving without changes adds nothing to the history", async () => {
    const { data: id } = await saveCustomer(owner, company, { first_name: "Same", display_name: "Same" });
    await saveCustomer(owner, company, { first_name: "Same", display_name: "Same" }, id);
    const { data } = await rows(owner, sql`select event_type from activity_events where entity_id = ${id}`);
    expect(data).toEqual([{ event_type: "created" }]);
  });

  it("history cannot be written, changed or deleted", async () => {
    for (const attempt of [
      sql`insert into activity_events (company_id, entity_type, entity_id, event_type, actor_type) values (${company}, 'x', ${company}, 'x', 'user')`,
      sql`update activity_events set event_type = 'x' where company_id = ${company}`,
      sql`delete from activity_events where company_id = ${company}`,
      sql`delete from customers where company_id = ${company}`,
    ])
      expect((await rows(owner, attempt)).error?.code).toBe("42501");
  });
});

describe("finding", () => {
  it("finds duplicates by phone, email and address written differently", async () => {
    const { data: id } = await saveCustomer(owner, company, {
      first_name: "Dina",
      contacts: [phone("+1 (747) 555-0123"), { type: "email", value: "Dina@Example.com", is_primary: true }],
      addresses: [{ street: "100 N. Main St.", unit: "#4", zip: "91203-1234" }],
    });
    const check = async (data: object, exclude: string | null = null) =>
      (await duplicates(owner, company, data, exclude)).data;
    expect(await check({ contacts: [phone("747.555.0123")] })).toMatchObject([{ id, reason: "phone" }]);
    expect(await check({ contacts: [{ type: "email", value: " dina@example.COM" }] })).toMatchObject([{ id, reason: "email" }]);
    expect(await check({ addresses: [{ street: "100 n main st", unit: "4", zip: "91203" }] })).toMatchObject([{ id, reason: "address" }]);
    expect(await check({ addresses: [{ street: "100 n main st", unit: "5", zip: "91203" }] })).toEqual([]);
    expect(await check({ contacts: [phone("7475550123")] }, id)).toEqual([]);
  });

  it("searches by name, partial phone and address, and treats % as a plain character", async () => {
    await saveCustomer(owner, company, {
      first_name: "Зоя", last_name: "Тестова", contacts: [phone("(626) 555-0177")], addresses: [{ street: "77 Pine Rd", city: "Burbank" }],
    });
    for (const q of ["зоя", "тестова зоя", "626 555-01", "6265550177", "(626)555", "pine burbank"])
      expect((await list(q)).map((c) => c.display_name), q).toEqual(["Зоя Тестова"]);
    expect(await list("%")).toEqual([]);
  });

  it("a deleted customer leaves the list and comes back", async () => {
    const { data: id } = await saveCustomer(owner, company, { first_name: "Gone" });
    const set = (deleted_at: string | null) => rows(owner, sql`update customers set deleted_at = ${deleted_at} where id = ${id}`);
    await set(new Date().toISOString());
    expect(await list("gone")).toEqual([]);
    expect(await list("gone", "deleted")).toHaveLength(1);
    await set(null);
    expect(await list("gone")).toHaveLength(1);
  });
});
