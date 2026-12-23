import { z } from "zod";
import { views } from "@/domain/schedule";

const day = z.iso.date().or(z.literal("")).catch("");
export const scheduleQuery = z.object({ view: z.enum(views).catch("week"), date: day, person: z.uuid().or(z.literal("")).catch("") });

const moment = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
const minutes = z.coerce.number().int().min(5).max(1440);

/** A visit moved to another time; an empty time takes it off the schedule. */
export const planSchema = z.object({
  id: z.uuid(),
  start: z.union([z.literal(""), moment]),
  minutes,
});
export const slotSchema = z.object({ id: z.uuid().nullable(), start: moment, minutes, people: z.array(z.uuid()).max(50) });

export const reportQuery = z.object({ from: day, to: day });
export const reportNames = ["months", "debts", "jobs", "sources", "services"] as const;
export type ReportName = (typeof reportNames)[number];
