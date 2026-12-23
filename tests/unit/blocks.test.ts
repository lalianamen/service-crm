import { expect, test } from "vitest";
import { active, readShows, storeShows, type ItemKind } from "@/domain/blocks";
import { readTotals } from "@/features/jobs/read-form";
import { emptyOption, optionSchema, type ItemInput } from "@/schemas/job";

const item = (kind: ItemKind, price: string): ItemInput => ({
  id: null, kind, name: "Test", description: "", quantity: "2", unit: "", price, cost: "", supplier: "", taxable: true, price_item_id: null, save_to_price: false, children: [],
});

test("a switched-off block keeps its lines and leaves the total", () => {
  const option = { ...emptyOption(10), items: [item("service", "100"), item("equipment", "50")], off: [] as ItemKind[] };
  expect(readTotals(option).total).toBe(33000);
  expect(readTotals({ ...option, off: ["equipment"] }).total).toBe(22000);
  expect(active(option.items, ["equipment"])).toHaveLength(1);
  // the same choice in another order is the same
  expect(optionSchema.parse({ ...option, off: ["warranty", "equipment"] })).toMatchObject({ off: ["equipment", "warranty"], items: [{}, {}] });
});

test("what the customer sees is stored only where it differs from prices", () => {
  const shows = readShows({ material: "names", equipment: "nonsense" });
  expect(shows).toEqual({ service: "prices", equipment: "prices", material: "names", warranty: "prices" });
  expect(storeShows(shows)).toEqual({ material: "names" });
  expect(readShows(null).service).toBe("prices");
});
