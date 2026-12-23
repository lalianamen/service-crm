import { describe, expect, it } from "vitest";
import { customerListSchema, customerSchema, type CustomerInput } from "@/schemas/customer";

const contact = (type: "phone" | "email", value: string, is_primary = false) => ({ id: null, type, label: "", value, is_primary });
const base: CustomerInput = {
  first_name: "", last_name: "", company_name: "", display_name: "", type: "homeowner", source: "",
  payment_terms_days: "", do_not_service: false, sms_consent: false, email_consent: false,
  bills_to_customer_id: null, contacts: [], addresses: [],
};
const codes = (input: CustomerInput) => customerSchema.safeParse(input).error?.issues.map((i) => i.message);

describe("customerSchema", () => {
  it("needs a name, a company or a phone, and nothing more", () => {
    expect(codes(base)).toEqual(["name_company_or_phone_required"]);
    expect(codes({ ...base, contacts: [contact("email", "a@example.com")] })).toEqual(["name_company_or_phone_required"]);
    expect(codes({ ...base, last_name: "Test" })).toBeUndefined();
    expect(codes({ ...base, company_name: "Test LLC" })).toBeUndefined();
    expect(codes({ ...base, contacts: [contact("phone", "323 555 0100")] })).toBeUndefined();
  });

  it("drops empty rows and keeps exactly one primary contact of each type", () => {
    const result = customerSchema.parse({
      ...base,
      first_name: "Anna",
      contacts: [contact("phone", ""), contact("phone", "3235550100"), contact("phone", "3235550101", true), contact("email", "a@example.com")],
      addresses: [{ id: null, street: " ", unit: "", city: "", state: "CA", zip: "", note: "", is_office: false }],
    });
    expect(result.contacts.map((c) => [c.value, c.is_primary])).toEqual([
      ["3235550100", false],
      ["3235550101", true],
      ["a@example.com", true],
    ]);
    expect(result.addresses).toEqual([]);
  });

  it("reports wrong contacts, days and an address without a street", () => {
    expect(
      codes({
        ...base,
        first_name: "Anna",
        payment_terms_days: "400",
        contacts: [contact("phone", "123"), contact("email", "nope")],
        addresses: [{ id: null, street: "", unit: "", city: "Glendale", state: "CA", zip: "", note: "", is_office: false }],
      })?.sort(),
    ).toEqual(["bad_days", "bad_email", "bad_phone", "street_required"]);
  });
});

it("a broken list address falls back to defaults instead of failing", () => {
  expect(customerListSchema.parse({ page: "-4", filter: "x", sort: ["a"], type: "zzz" })).toMatchObject({
    page: 1, filter: "all", sort: "recent", q: "",
  });
});
