import { beforeAll, describe, expect, it } from "vitest";
import { anon, invite, join, newCompany, newUser, phone, saveCustomer, type TestUser } from "./helpers";

const TABLES = ["companies", "memberships", "invitations", "customers", "customer_contacts", "addresses", "activity_events"] as const;

let ownerA: TestUser, ownerB: TestUser, office: TestUser, technician: TestUser;
let companyA: string, companyB: string, customerA: string;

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
    const own = await ownerA.client.from(table).select("*").eq(column as "id", companyA);
    expect(own.error).toBeNull();
    expect(own.data!.length).toBeGreaterThan(0);
    const foreign = await ownerB.client.from(table).select("*").eq(column as "id", companyA);
    expect(foreign.data ?? []).toEqual([]);
  });

  it("the owner of B cannot change A", async () => {
    expect((await ownerB.client.from("customers").update({ first_name: "X" }).eq("id", customerA).select()).data).toEqual([]);
    expect((await ownerB.client.from("companies").update({ name: "X" }).eq("id", companyA).select()).data).toEqual([]);
    expect((await saveCustomer(ownerB, companyA, { first_name: "X" })).error?.code).toBe("42501");
    expect((await saveCustomer(ownerB, companyB, { first_name: "X" }, customerA)).error?.message).toBe("not_found");
    expect((await invite(ownerB, companyA, "office")).error?.code).toBe("42501");
  });

  it("list and duplicate search answer nothing about A", async () => {
    expect((await ownerB.client.rpc("list_customers", { p_company: companyA })).data).toEqual([]);
    const found = await ownerB.client.rpc("find_customer_duplicates", {
      p_company: companyA, p_exclude: null as never, p_data: { contacts: [phone("3235550100")] },
    });
    expect(found.data).toEqual([]);
  });

  it("rows of two companies cannot be linked", async () => {
    const contact = await ownerB.client.from("customer_contacts").insert({ company_id: companyB, customer_id: customerA, type: "phone", value: "3235550199" });
    expect(contact.error?.code).toBe("23503");
    const payer = await saveCustomer(ownerB, companyB, { first_name: "X", bills_to_customer_id: customerA });
    expect(payer.error?.code).toBe("23503");
  });

  it("a customer cannot be moved to another company, even by the owner of both", async () => {
    const second = await newCompany(ownerA, "Company A2");
    const moved = await ownerA.client.from("customers").update({ company_id: second }).eq("id", customerA);
    expect(moved.error).not.toBeNull();
  });

  it("someone who is not signed in reads nothing", async () => {
    for (const table of TABLES) expect((await anon().from(table).select("*")).data ?? []).toEqual([]);
    expect((await anon().rpc("list_customers", { p_company: companyA })).error).not.toBeNull();
  });
});

describe("roles", () => {
  it("an employee sees the company, but no customers, history or colleagues", async () => {
    expect((await technician.client.from("companies").select("id")).data).toEqual([{ id: companyA }]);
    for (const table of ["customers", "customer_contacts", "addresses", "activity_events", "invitations"] as const)
      expect((await technician.client.from(table).select("*")).data, table).toEqual([]);
    expect((await technician.client.rpc("list_customers", { p_company: companyA })).data).toEqual([]);
    expect((await technician.client.from("memberships").select("user_id")).data).toEqual([{ user_id: technician.id }]);
    expect((await saveCustomer(technician, companyA, { first_name: "X" })).error?.code).toBe("42501");
  });

  it("an administrator works with customers, but not with the company and the team", async () => {
    expect((await saveCustomer(office, companyA, { first_name: "Office" })).error).toBeNull();
    expect((await office.client.from("companies").update({ name: "X" }).eq("id", companyA).select()).data).toEqual([]);
    expect((await office.client.from("invitations").select("*")).data).toEqual([]);
    expect((await invite(office, companyA, "office")).error?.code).toBe("42501");
    const { data } = await office.client.from("memberships").select("id").eq("user_id", office.id).single();
    const promoted = await office.client.rpc("update_member", { p_company: companyA, p_member: data!.id, p_role: "owner" });
    expect(promoted.error?.message).toBe("forbidden");
  });

  it("nobody writes memberships or companies directly", async () => {
    expect((await office.client.from("memberships").update({ role: "owner" }).eq("user_id", office.id)).error?.code).toBe("42501");
    expect((await ownerB.client.from("memberships").insert({ company_id: companyA, user_id: ownerB.id, role: "owner" })).error?.code).toBe("42501");
    expect((await ownerA.client.from("companies").update({ created_by: ownerB.id } as never).eq("id", companyA)).error?.code).toBe("42501");
  });

  it("the last owner cannot leave, a removed employee loses access and can return", async () => {
    const owner = await newUser("Solo");
    const company = await newCompany(owner, "Solo");
    const member = await join(owner, company, "office", "Helper");
    const { data: rows } = await owner.client.from("memberships").select("id, user_id").eq("company_id", company);
    const idOf = (u: TestUser) => rows!.find((r) => r.user_id === u.id)!.id;
    const set = (id: string, role: "owner" | "office" | null) =>
      owner.client.rpc("update_member", { p_company: company, p_member: id, p_role: role as "office" });

    expect((await set(idOf(owner), "office")).error?.message).toBe("last_owner");
    expect((await set(idOf(owner), null)).error?.message).toBe("last_owner");
    expect((await set(idOf(member), null)).error).toBeNull();
    expect((await member.client.from("companies").select("id")).data).toEqual([]);

    const again = await invite(owner, company, "technician");
    expect((await member.client.rpc("accept_invitation", { p_token: again.token })).error).toBeNull();
    expect((await member.client.from("memberships").select("role")).data).toEqual([{ role: "technician" }]);
  });
});

describe("invitations", () => {
  it("work once, and not after they expire or are revoked", async () => {
    const [first, second] = await Promise.all([newUser("First"), newUser("Second")]);
    const once = await invite(ownerA, companyA, "technician");
    expect((await anon().rpc("invitation_preview", { p_token: once.token })).data).toEqual([{ company_name: "Company A", role: "technician" }]);
    const race = await Promise.all([first, second].map((u) => u.client.rpc("accept_invitation", { p_token: once.token })));
    expect(race.filter((r) => !r.error)).toHaveLength(1);
    expect((await anon().rpc("invitation_preview", { p_token: once.token })).data).toEqual([]);

    const outsider = await newUser("Outsider");
    const expired = await invite(ownerA, companyA, "office", -1000);
    expect((await outsider.client.rpc("accept_invitation", { p_token: expired.token })).error?.message).toBe("invitation_invalid");
    const revoked = await invite(ownerA, companyA, "office");
    await ownerA.client.from("invitations").update({ revoked_at: new Date().toISOString() }).eq("company_id", companyA).is("accepted_at", null);
    expect((await outsider.client.rpc("accept_invitation", { p_token: revoked.token })).error?.message).toBe("invitation_invalid");
  });

  it("cannot make an owner", async () => {
    expect((await invite(ownerA, companyA, "owner")).error?.code).toBe("23514");
  });
});
