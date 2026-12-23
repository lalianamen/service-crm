/** Days are "2026-12-23", moments are the wall clock of the company: "2026-12-23T14:30". */
export const views = ["day", "week", "month", "list"] as const;
export type View = (typeof views)[number];
/** How long a visit takes when nobody said. */
export const USUAL_MINUTES = 60;
export const durations = [30, 60, 90, 120, 180, 240, 360, 480] as const;

const DAY = 86_400_000;
const at = (local: string) => Date.parse(`${local.length === 10 ? `${local}T00:00` : local}Z`);
export const shift = (local: string, minutes: number) => new Date(at(local) + minutes * 60_000).toISOString().slice(0, 16);
export const nextDay = (day: string, days = 1) => new Date(at(day) + days * DAY).toISOString().slice(0, 10);
export const minutesOf = (local: string) => Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));

/** Days on the screen. A month is shown in full weeks. */
export function daysOf(view: View, day: string, sundayFirst: boolean): string[] {
  const from = (start: string, count: number) => Array.from({ length: count }, (_, i) => nextDay(start, i));
  const weekStart = (d: string) => nextDay(d, -((new Date(at(d)).getUTCDay() + (sundayFirst ? 0 : 6)) % 7));
  if (view === "day") return [day];
  if (view === "week") return from(weekStart(day), 7);
  if (view === "list") return from(day, 30);
  const first = weekStart(`${day.slice(0, 7)}-01`);
  const last = nextDay(`${moveDay("month", `${day.slice(0, 7)}-01`, 1)}`, -1);
  const weeks = Math.ceil(((at(last) - at(first)) / DAY + 1) / 7);
  return from(first, weeks * 7);
}

export function moveDay(view: View, day: string, step: 1 | -1): string {
  if (view !== "month") return nextDay(day, step * { day: 1, week: 7, list: 30 }[view]);
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + step, 1)).toISOString().slice(0, 10);
}

export type Slot = { id: string; start: string; minutes: number; people: string[] };
const cross = (a: Slot, b: Slot) => at(a.start) < at(b.start) + b.minutes * 60_000 && at(b.start) < at(a.start) + a.minutes * 60_000;
/** Two visits at one time need the same person. A visit without a person may be anybody's, so it counts too. */
export const clash = (a: Slot, b: Slot) =>
  a.id !== b.id && cross(a, b) && (!a.people.length || !b.people.length || a.people.some((p) => b.people.includes(p)));
export const clashing = (slots: Slot[]) => new Set(slots.filter((a) => slots.some((b) => clash(a, b))).map((s) => s.id));

/** Side by side places for visits that share time: which column, out of how many. */
export function lanes(slots: Slot[]): Map<string, { lane: number; of: number }> {
  const result = new Map<string, { lane: number; of: number }>();
  let group: { slot: Slot; lane: number }[] = [];
  const close = () => {
    const of = Math.max(...group.map((g) => g.lane)) + 1;
    for (const g of group) result.set(g.slot.id, { lane: g.lane, of });
    group = [];
  };
  for (const slot of slots.toSorted((a, b) => at(a.start) - at(b.start))) {
    if (group.length && !group.some((g) => cross(g.slot, slot))) close();
    let lane = 0;
    while (group.some((g) => g.lane === lane && cross(g.slot, slot))) lane++;
    group.push({ slot, lane });
  }
  if (group.length) close();
  return result;
}

/** Parts of a date to show. */
export type DayFormat = Pick<Intl.DateTimeFormatOptions, "dateStyle" | "weekday" | "day" | "month" | "year">;
