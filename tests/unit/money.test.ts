import { describe, expect, it } from "vitest";
import { calculate, lineTotal, parseCents, parseNumber, settle, type Line } from "@/domain/money";

const line = (price_cents: number, taxable = false, quantity = 1, children?: Line[]): Line => ({ price_cents, taxable, quantity, children });
const none = { type: "amount" as const, value: 0 };

describe("the examples of the owner", () => {
  const lines = [line(65000), line(34349, true)];
  it("without tax", () => {
    expect(calculate(lines, none, 0)).toMatchObject({ subtotal: 99349, discount: 0, tax: 0, total: 99349 });
  });
  it("discount and tax", () => {
    expect(calculate(lines, { type: "percent", value: 1000 }, 9.75)).toEqual({
      subtotal: 99349, discount: 9935, taxable: 30914, tax: 3014, total: 92428,
    });
  });
  it("partial payment", () => {
    expect(settle(92428, 50000, 0)).toEqual({ balance: 42428, overpaid: 0, status: "partial" });
  });
  it("refund", () => {
    expect(settle(92428, 92428, 10000)).toEqual({ balance: 10000, overpaid: 0, status: "partial" });
  });
});

it("rounds half a cent up", () => {
  expect(lineTotal(line(333, false, 1.5))).toBe(500);
  expect(lineTotal(line(1, false, 0.499))).toBe(0);
  expect(lineTotal(line(1_000_000_000, false, 999_999.999))).toBe(999_999_999_000_000);
});

it("priced sub-lines replace the price of the line, each with its own tax", () => {
  const parent = line(99900, true, 3, [line(18000), line(5000, true, 2), line(0)]);
  expect(lineTotal(parent)).toBe(28000);
  expect(calculate([parent], none, 10)).toMatchObject({ subtotal: 28000, taxable: 10000, tax: 1000, total: 29000 });
  expect(lineTotal(line(12000, false, 1, [line(0)]))).toBe(12000);
});

it("a discount is never more than the subtotal", () => {
  expect(calculate([line(5000, true)], { type: "amount", value: 9000 }, 9.75)).toMatchObject({ discount: 5000, tax: 0, total: 0 });
  expect(calculate([], { type: "percent", value: 1000 }, 9.75).total).toBe(0);
});

it("an overpayment is separate, nothing to pay is paid", () => {
  expect(settle(10000, 12000, 0)).toEqual({ balance: 0, overpaid: 2000, status: "paid" });
  expect(settle(10000, 0, 0).status).toBe("unpaid");
});

it("reads money the way people type it", () => {
  for (const [text, cents] of [["180", 18000], ["$1,234.50", 123450], ["343,49", 34349], ["1,234", 123400], [".5", 50], ["12.", 1200], ["", null]] as const)
    expect(parseCents(text)).toBe(cents);
  for (const bad of ["12.345", "abc", "-5", "1,23,4", "1.2.3"]) expect(parseCents(bad)).toBeUndefined();
  expect(parseNumber("2.125", 3)).toBe(2.125);
});
