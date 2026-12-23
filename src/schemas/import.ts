import { z } from "zod";
import { importFields, importKinds, type ImportField } from "@/domain/import";

export const MAX_ROWS = 5000;
const fields = [...new Set(Object.values(importFields).flat())] as ImportField[];

export const importSchema = z.object({
  kind: z.enum(importKinds),
  file: z.string().trim().min(1).max(300),
  /** Only counts: everything is tried and nothing stays. */
  dry: z.boolean(),
  /** What each word of the status column means here. */
  states: z.record(z.string().max(300), z.string().max(30)),
  rows: z.array(z.partialRecord(z.enum(fields as [ImportField, ...ImportField[]]), z.string().max(10_000))).min(1).max(MAX_ROWS),
});
export type ImportRequest = z.input<typeof importSchema>;

/** Codes of what a line of the file could not do, or did differently. */
export const importProblems = [
  "no_name", "bad_number", "number_taken", "bad_money", "bad_date", "no_date", "no_job", "job_has_invoice", "total_differs", "no_amount",
  "already_paid", "refund_no_payment", "repeated", "similar_customer",
] as const;
export type ImportProblem = (typeof importProblems)[number];
export const reportSchema = z.object({
  rows: z.number(), created: z.number(), skipped: z.number(), new_customers: z.number(), new_jobs: z.number(),
  file_cents: z.number(), made_cents: z.number(), paid_cents: z.number(),
  errors: z.array(z.object({ row: z.number(), code: z.enum(importProblems) })),
  warnings: z.array(z.object({ row: z.number(), code: z.enum(importProblems) })),
});
export type ImportReport = z.output<typeof reportSchema>;
