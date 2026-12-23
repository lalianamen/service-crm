import { expect, it } from "vitest";
import { clashing, daysOf, lanes, moveDay, shift } from "@/domain/schedule";

const slot = (id: string, time: string, minutes = 60, people: string[] = []) => ({ id, start: `2026-12-23T${time}`, minutes, people });

it("shows whole weeks of a month and starts a week the local way", () => {
  expect(daysOf("week", "2026-12-23", false)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
  expect(daysOf("week", "2026-12-23", true)[0]).toBe("2026-12-20");
  const month = daysOf("month", "2026-12-23", false);
  expect([month[0], month.at(-1), month.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
  // February 2027 starts on Monday and fits in four weeks
  expect(daysOf("month", "2027-02-10", false)).toHaveLength(28);
  expect(moveDay("month", "2026-12-31", 1)).toBe("2027-01-01");
  expect(moveDay("week", "2026-12-31", 1)).toBe("2027-01-07");
  expect(shift("2026-12-31T23:30", 60)).toBe("2027-01-01T00:30");
});

it("warns only when one person has two visits at once", () => {
  expect([...clashing([slot("a", "10:00"), slot("b", "11:00")])]).toEqual([]);
  expect([...clashing([slot("a", "10:00", 90), slot("b", "11:00")])]).toEqual(["a", "b"]);
  expect([...clashing([slot("a", "10:00", 90, ["x"]), slot("b", "11:00", 60, ["y"])])]).toEqual([]);
  expect([...clashing([slot("a", "10:00", 90, ["x"]), slot("b", "11:00", 60, ["y", "x"])])]).toEqual(["a", "b"]);
});

it("puts visits of one time side by side", () => {
  const places = lanes([slot("a", "10:00", 120), slot("b", "10:30"), slot("c", "11:30"), slot("d", "13:00")]);
  expect(Object.fromEntries(places)).toEqual({ a: { lane: 0, of: 2 }, b: { lane: 1, of: 2 }, c: { lane: 1, of: 2 }, d: { lane: 0, of: 1 } });
});
