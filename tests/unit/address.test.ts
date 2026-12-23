import { expect, it } from "vitest";
import { readAddresses, readZip, shortStreet } from "@/lib/address";

it("writes streets the way people type them", () => {
  expect(shortStreet("South Brand Boulevard")).toBe("S Brand Blvd");
  expect(shortStreet("West 3rd Street")).toBe("W 3rd St");
  expect(shortStreet("East Broadway")).toBe("E Broadway");
  expect(shortStreet("West Boulevard")).toBe("West Blvd");
  expect(shortStreet("Avenue of the Stars")).toBe("Avenue of the Stars");
  expect(shortStreet("Broadway")).toBe("Broadway");
});

it("keeps the typed house number and does not guess the ZIP when the house is unknown", () => {
  const street = { street: "Test Avenue", city: "Burbank", state_code: "CA", postcode: "91502" };
  const exact = { ...street, housenumber: "12", postcode: "91505" };
  expect(readAddresses({ results: [exact, { ...exact, postcode: "91502" }, { ...street, city: "Glendale" }, street, { city: "Burbank" }] }, "12b test")).toEqual([
    { street: "12 Test Ave", city: "Burbank", state: "CA", zip: "91505", exact: true },
    { street: "12b Test Ave", city: "Glendale", state: "CA", zip: "", exact: false },
    { street: "12b Test Ave", city: "Burbank", state: "CA", zip: "", exact: false },
  ]);
  expect(readAddresses({ results: [street] })[0].street).toBe("Test Ave");
  expect(readAddresses({ results: [street, exact] })).toHaveLength(1);
  expect(readAddresses({ results: [{ ...exact, postcode: "91204;91206" }] })[0].zip).toBe("");
  // a neighbor instead of the house that was typed
  expect(readAddresses({ results: [exact] }, "740 test")).toEqual([
    { street: "740 Test Ave", city: "Burbank", state: "CA", zip: "", exact: false },
  ]);
});

it("takes the official ZIP only for the same street and house", () => {
  const answer = (...found: string[]) => ({ result: { addressMatches: found.map((matchedAddress) => ({ matchedAddress })) } });
  expect(readZip(answer("12 N TEST AVE, BURBANK, CA, 91505"), "12 N Test Ave")).toBe("91505");
  expect(readZip(answer("12 S TEST AVE, BURBANK, CA, 91505"), "12 N Test Ave")).toBeNull();
  expect(readZip(answer("12 N TEST AVE, BURBANK, CA, 91505", "12 N TEST AVE, BURBANK, CA, 91502"), "12 N Test Ave")).toBeNull();
  expect(readZip(answer(), "12 N Test Ave")).toBeNull();
});
