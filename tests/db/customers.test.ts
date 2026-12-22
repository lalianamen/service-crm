import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { newCompany, newUser, phone, saveCustomer, type TestUser } from "./helpers";

let owner: TestUser, company: string;
beforeAll(async () => {
  owner = await newUser("Olga Test");
  company = await newCompany(owner, "Customers Inc");
}, 30_000);

const list = async (args: object = {}) => {
  const { data, error } = await owner.client.rpc("list_customers", { p_company: company, ...args });
  if (error) throw error;
  return data;
};

describe("saving", () => {
  it("a repeated request does not create a second customer or company", async () => {
    const request = randomUUID();
    const results = await Promise.all([1, 2, 3].map(() => saveCustomer(owner, company, { first_name: "Once" }, null, request)));
    expect(new Set(results.map((r) => r.data)).size).toBe(1);
    expect(await list({ p_query: "once" })).toHaveLength(1);

    const companyRequest = randomUUID();
    const user = await newUser("Double");
    const ids = await Promise.all([newCompany(user, "Twice", companyRequest), newCompany(user, "Twice", companyRequest)]);
    expect(ids[0]).toBe(ids[1]);
  });

  it("only a phone is enough, nothing is not", async () => {
    const saved = await saveCustomer(owner, company, { contacts: [phone("818 555 0111")] });
    expect(saved.error).toBeNull();
    expect((await list({ p_query: "8185550111" }))[0]).toMatchObject({ display_name: "Customer", needs_details: true });
    expect((await saveCustomer(owner, company, { source: "Yelp" })).error?.message).toBe("name_company_or_phone_required");
  });

  it("moves the primary mark, removes contacts softly and logs exact changes", async () => {
    const { data: id } = await saveCustomer(owner, company, {
      first_name: "Pavel", contacts: [phone("213-555-0001"), phone("213-555-0002", false)], addresses: [{ street: "5 Oak Ave", zip: "90001" }],
    });
    const before = await owner.client.from("customer_contacts").select("id, value").eq("customer_id", id!).order("value");
    const [one, two] = before.data!;
    const edited = await saveCustomer(owner, company, {
      first_name: "Pavel", last_name: "Test",
      contacts: [{ ...phone("213-555-0001", false), id: one.id }, { ...phone("213-555-0002"), id: two.id }],
    }, id);
    expect(edited.error).toBeNull();
    const primary = await owner.client.from("customer_contacts").select("value").eq("customer_id", id!).eq("is_primary", true);
    expect(primary.data).toEqual([{ value: "213-555-0002" }]);

    await saveCustomer(owner, company, { first_name: "Pavel", last_name: "Test", contacts: [{ ...phone("213-555-0002"), id: two.id }] }, id);
    const removed = await owner.client.from("customer_contacts").select("deleted_at").eq("id", one.id).single();
    expect(removed.data!.deleted_at).not.toBeNull();

    const { data: events } = await owner.client.from("activity_events").select("*").eq("entity_id", id!).order("id");
    expect(events!.map((e) => e.event_type)).toEqual(expect.arrayContaining(["created", "updated", "address_deleted", "contact_deleted"]));
    const update = events!.find((e) => e.event_type === "updated")!;
    expect(update.data).toMatchObject({ changes: { last_name: { from: "", to: "Test" } } });
    expect(update.actor_name).toBe("Olga Test");
  });

  it("saving without changes adds nothing to the history", async () => {
    const { data: id } = await saveCustomer(owner, company, { first_name: "Same", display_name: "Same" });
    await saveCustomer(owner, company, { first_name: "Same", display_name: "Same" }, id);
    const { data } = await owner.client.from("activity_events").select("event_type").eq("entity_id", id!);
    expect(data).toEqual([{ event_type: "created" }]);
  });

  it("history cannot be written, changed or deleted", async () => {
    const own = owner.client.from("activity_events");
    expect((await own.insert({ company_id: company, entity_type: "x", entity_id: company, event_type: "x", actor_type: "user" })).error?.code).toBe("42501");
    expect((await owner.client.from("activity_events").update({ event_type: "x" }).eq("company_id", company)).error?.code).toBe("42501");
    expect((await owner.client.from("activity_events").delete().eq("company_id", company)).error?.code).toBe("42501");
    expect((await owner.client.from("customers").delete().eq("company_id", company)).error?.code).toBe("42501");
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
      (await owner.client.rpc("find_customer_duplicates", { p_company: company, p_exclude: exclude as string, p_data: data as never })).data;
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
      expect((await list({ p_query: q })).map((c) => c.display_name), q).toEqual(["Зоя Тестова"]);
    expect(await list({ p_query: "%" })).toEqual([]);
  });

  it("a deleted customer leaves the list and comes back", async () => {
    const { data: id } = await saveCustomer(owner, company, { first_name: "Gone" });
    const set = (deleted_at: string | null) => owner.client.from("customers").update({ deleted_at }).eq("id", id!);
    await set(new Date().toISOString());
    expect(await list({ p_query: "gone" })).toEqual([]);
    expect(await list({ p_query: "gone", p_filter: "deleted" })).toHaveLength(1);
    await set(null);
    expect(await list({ p_query: "gone" })).toHaveLength(1);
  });
});
