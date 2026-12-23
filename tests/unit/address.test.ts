import { expect, it } from "vitest";
import { readAddresses, shortStreet } from "@/lib/address";

it("writes streets the way people type them", () => {
  expect(shortStreet("South Brand Boulevard")).toBe("S Brand Blvd");
  expect(shortStreet("West 3rd Street")).toBe("W 3rd St");
  expect(shortStreet("West Boulevard")).toBe("West Blvd");
  expect(shortStreet("Avenue of the Stars")).toBe("Avenue of the Stars");
  expect(shortStreet("Broadway")).toBe("Broadway");
});

it("keeps the typed house number and does not guess the ZIP when the house is unknown", () => {
  const street = { street: "Test Avenue", city: "Burbank", state_code: "CA", postcode: "91502" };
  const exact = { ...street, housenumber: "12", postcode: "91505" };
  expect(readAddresses({ results: [exact, exact, street, { city: "Burbank" }] }, "14b test")).toEqual([
    { street: "12 Test Ave", city: "Burbank", state: "CA", zip: "91505", exact: true },
    { street: "14b Test Ave", city: "Burbank", state: "CA", zip: "", exact: false },
  ]);
  expect(readAddresses({ results: [street] })[0].street).toBe("Test Ave");
});
