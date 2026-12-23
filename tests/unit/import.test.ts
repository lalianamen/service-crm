import { describe, expect, it } from "vitest";
import { fitTotal, guessState, readDate, readMoney, readNumber } from "@/domain/import";

describe("reading a file of another system", () => {
  it.each([["$1,234.50", 123450], ["1234.5", 123450], ["(50.00)", -5000], ["-$20", -2000], ["$0.00", 0], ["", null], ["12,500", 1250000], ["abc", undefined]])("money %s", (text, cents) => {
    expect(readMoney(text)).toBe(cents);
  });
  it.each([
    ["01/31/2026", "2026-01-31"], ["1/5/26", "2026-01-05"], ["2026-02-03", "2026-02-03"], ["2026-02-03T14:05:00Z", "2026-02-03T14:05"], ["Jan 5, 2026", "2026-01-05"],
    ["Mon, January 5, 2026 2:30pm", "2026-01-05T14:30"], ["01/05/2026 12:15 AM", "2026-01-05T00:15"], ["13/40/2026", undefined], ["02/30/2026", undefined], ["", null], ["soon", undefined],
  ])("date %s", (text, day) => {
    expect(readDate(text)).toBe(day);
  });
  it("numbers with parts", () => {
    expect(readNumber("127-2")).toEqual({ number: 127, part: 2 });
    expect(readNumber("#164")).toEqual({ number: 164, part: null });
    expect(readNumber("none")).toBeNull();
  });
  it("words of statuses", () => {
    expect(["Complete rated", "Pro canceled", "Needs scheduling", "Scheduled", "In progress"].map((w) => guessState("jobs", w))).toEqual(["completed", "canceled", "unscheduled", "scheduled", "in_progress"]);
  });
});

describe("the total of the file stays exact", () => {
  const line = (name: string, price_cents: number, quantity = 1) => ({ name, price_cents, quantity });
  const fit = (lines: ReturnType<typeof line>[], total: number | null, tax = 0, discount = 0) => fitTotal(lines, total, tax, discount, (name, cents) => line(name, cents));
  it("no lines, only a total", () => {
    expect(fit([], 39500)).toMatchObject({ lines: [{ name: "Work", price_cents: 39500 }], totals: { total: 39500 } });
  });
  it("lines smaller or larger than the total", () => {
    expect(fit([line("A", 10000)], 12500).totals.total).toBe(12500);
    expect(fit([line("A", 10000)], 7500)).toMatchObject({ discount: 2500, totals: { total: 7500 } });
  });
  it("tax and discount in dollars", () => {
    const cases = [[92428, 3014, 9935, 99349], [10733, 733, 0, 10000], [4101, 1, 0, 4100], [105, 5, 0, 100]] as const;
    for (const [total, tax, discount, price] of cases) expect(fit([line("A", price)], total, tax, discount).totals.total, String(total)).toBe(total);
  });
  it("random documents", () => {
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 2000; i++) {
      const prices = Array.from({ length: next(4) }, () => line("x", next(500_000), 1 + next(3)));
      const sum = prices.reduce((s, l) => s + l.price_cents * l.quantity, 0);
      const discount = next(2) ? 0 : next(sum + 1);
      const tax = next(2) ? 0 : next(Math.max(sum - discount, 1));
      const total = sum - discount + tax + (next(3) ? 0 : next(1000));
      expect(fit(prices, total, tax, discount).totals.total).toBe(total);
    }
  });
});
