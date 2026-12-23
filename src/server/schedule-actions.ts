"use server";

import { revalidatePath } from "next/cache";
import { sql } from "kysely";
import { fromLocalInput } from "@/lib/time";
import { shift } from "@/domain/schedule";
import type { JobStatus } from "@/lib/database.types";
import { planSchema, slotSchema } from "@/schemas/schedule";
import { MANAGERS, requireCompany } from "./context";
import { errorCode, type ErrorCode } from "./result";
import { findClashes, type Clash } from "./schedule";

export type PlanResult = { error: ErrorCode } | { ok: true; clashes: Clash[] };

/** Puts a job on the schedule, moves it or takes it off. Two visits at one time are allowed, the answer names them. */
export async function planJob(input: { id: string; start: string; minutes: number }): Promise<PlanResult> {
  const { db, company } = await requireCompany(MANAGERS);
  const plan = planSchema.safeParse(input);
  if (!plan.success) return { error: "invalid" };
  const { id, start, minutes } = plan.data;
  const moment = (local: string) => fromLocalInput(local, company.timezone);
  try {
    const people = await db(async (q) => {
      const job = await q
        .updateTable("jobs")
        .set({
          scheduled_start: start ? moment(start) : null,
          scheduled_end: start ? moment(shift(start, minutes)) : null,
          status: sql<JobStatus>`(case when status in ('unscheduled', 'scheduled') then ${start ? "scheduled" : "unscheduled"} else status::text end)::job_status`,
        })
        .where("company_id", "=", company.id)
        .where("id", "=", id)
        .where("deleted_at", "is", null)
        .where("status", "not in", ["completed", "canceled"])
        .returning("id")
        .executeTakeFirst();
      if (!job) return null;
      return (await q.selectFrom("job_assignees").select("user_id").where("job_id", "=", id).where("deleted_at", "is", null).execute()).map((a) => a.user_id);
    });
    if (!people) return { error: "job_changed" };
    revalidatePath("/", "layout");
    return { ok: true, clashes: start ? await findClashes({ id, start, minutes, people }) : [] };
  } catch (error) {
    return { error: errorCode(error) };
  }
}

/** Asked by the form of a job while the time is being chosen. */
export async function checkTime(input: { id: string | null; start: string; minutes: string; people: string[] }): Promise<Clash[]> {
  await requireCompany(MANAGERS);
  const slot = slotSchema.safeParse({ ...input, minutes: input.minutes || 60 });
  return slot.success ? findClashes({ ...slot.data, id: slot.data.id ?? "" }) : [];
}
