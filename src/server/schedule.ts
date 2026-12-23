import "server-only";
import { sql } from "kysely";
import { clash, nextDay, shift, USUAL_MINUTES, type Slot } from "@/domain/schedule";
import type { JobStatus } from "@/lib/database.types";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { requireCompany } from "./context";

type Row = {
  id: string; number: number; title: string; status: JobStatus; customer: string; address: string;
  starts: string; ends: string | null; planned: boolean; people: string[]; names: string;
};
export type Visit = Slot & Pick<Row, "number" | "title" | "status" | "customer" | "address" | "planned" | "names">;

/** Visits from one day to another, both included. A technician gets only their own. */
export async function getVisits(from: string, to: string): Promise<Visit[]> {
  const { db, company } = await requireCompany();
  const midnight = (day: string) => fromLocalInput(`${day}T00:00`, company.timezone);
  const { rows } = await db((q) => sql<Row>`select * from list_schedule(${company.id}, ${midnight(from)}, ${midnight(nextDay(to))})`.execute(q));
  return rows.map(({ starts, ends, ...row }) => ({
    ...row,
    start: toLocalInput(starts, company.timezone),
    minutes: row.planned && ends ? Math.max(5, Math.round((Date.parse(ends) - Date.parse(starts)) / 60_000)) : USUAL_MINUTES,
  }));
}

/** Visits that are still to be done and take the same time of the same people. */
export async function findClashes(slot: Slot) {
  const visits = await getVisits(nextDay(slot.start.slice(0, 10), -1), shift(slot.start, slot.minutes).slice(0, 10));
  return visits.filter((v) => v.planned && v.status !== "completed" && clash(v, slot)).map(({ number, customer, start }) => ({ number, customer, start }));
}
export type Clash = Awaited<ReturnType<typeof findClashes>>[number];
