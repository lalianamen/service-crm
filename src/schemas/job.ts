import { z } from "zod";
import { parseCents, parseNumber } from "@/domain/money";

export const itemKinds = ["service", "equipment", "material"] as const;
export type ItemKind = (typeof itemKinds)[number];

const text = (max: number) => z.string().trim().max(max, "too_long");
const MAX = 1_000_000_000;

const money = z.string().transform((value, ctx) => {
  const cents = parseCents(value);
  if (cents !== undefined && (cents ?? 0) <= MAX) return cents;
  ctx.addIssue({ code: "custom", message: "bad_money" });
  return z.NEVER;
});
const quantity = z.string().transform((value, ctx) => {
  const number = parseNumber(value, 3) === null ? 1 : parseNumber(value, 3);
  if (number && number <= 1_000_000) return number;
  ctx.addIssue({ code: "custom", message: "bad_quantity" });
  return z.NEVER;
});
const percent = z.string().transform((value, ctx) => {
  const number = parseNumber(value, 3) ?? (value.trim() ? undefined : 0);
  if (number !== undefined && number <= 100) return number;
  ctx.addIssue({ code: "custom", message: "bad_percent" });
  return z.NEVER;
});
const localTime = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "bad_date")]);

const childSchema = z.object({
  id: z.uuid().nullable(),
  name: text(300),
  quantity,
  price: money,
  taxable: z.boolean(),
});
export const itemSchema = z.object({
  id: z.uuid().nullable(),
  kind: z.enum(itemKinds),
  name: text(300).min(1, "name_required"),
  description: text(5000),
  quantity,
  unit: text(30),
  price: money,
  cost: money,
  taxable: z.boolean(),
  price_item_id: z.uuid().nullable(),
  save_to_price: z.boolean(),
  children: z.array(childSchema).max(50),
});

export const jobSchema = z
  .object({
    customer_id: z.uuid().nullable(),
    /** Someone new, typed right in the job. */
    new_customer: z.object({ name: text(200), phone: text(50), type: z.enum(["homeowner", "business"]) }).nullable(),
    title: text(300),
    work_mode: z.enum(["field", "shop"]),
    place: z.object({ street: text(300), unit: text(50), city: text(100), state: text(50), zip: text(20), note: text(1000) }),
    scheduled: localTime,
    /** Filled for a job that is done already. */
    completed: localTime,
    note: text(10_000),
    discount_type: z.enum(["amount", "percent"]),
    discount: z.string(),
    tax_rate: percent,
    assignees: z.array(z.uuid()).max(50),
    items: z.array(itemSchema).max(200),
  })
  .superRefine((job, ctx) => {
    if (!job.customer_id && !job.new_customer?.name && !job.new_customer?.phone)
      ctx.addIssue({ code: "custom", path: ["customer_id"], message: "customer_required" });
    if (job.new_customer?.phone && job.new_customer.phone.replace(/\D/g, "").length < 7)
      ctx.addIssue({ code: "custom", path: ["new_customer", "phone"], message: "bad_phone" });
    if (!job.place.street && (job.place.unit || job.place.city || job.place.zip))
      ctx.addIssue({ code: "custom", path: ["place", "street"], message: "street_required" });
    job.items.forEach((item, i) =>
      item.children.forEach((child, k) => {
        if (!child.name && child.price)
          ctx.addIssue({ code: "custom", path: ["items", i, "children", k, "name"], message: "name_required" });
      }),
    );
    const value = readDiscount(job.discount_type, job.discount);
    if (value === undefined) ctx.addIssue({ code: "custom", path: ["discount"], message: job.discount_type === "percent" ? "bad_percent" : "bad_money" });
  })
  .transform(({ discount, ...job }) => ({
    ...job,
    discount_value: readDiscount(job.discount_type, discount) ?? 0,
    items: job.items.map((item) => ({ ...item, children: item.children.filter((c) => c.name) })),
  }));

/** Cents, or hundredths of a percent. */
export function readDiscount(type: "amount" | "percent", value: string) {
  if (type === "amount") {
    const cents = parseCents(value);
    return cents === null ? 0 : cents === undefined || cents > MAX ? undefined : cents;
  }
  const number = parseNumber(value, 2);
  return number === null ? 0 : number === undefined || number > 100 ? undefined : Math.round(number * 100);
}

export type JobInput = z.input<typeof jobSchema>;
export type JobData = z.output<typeof jobSchema>;
export type ItemInput = JobInput["items"][number];

export const jobTabs = ["all", "unscheduled", "scheduled", "active", "completed", "canceled", "deleted"] as const;
export const jobListSchema = z.object({
  q: z.string().trim().max(200).catch(""),
  tab: z.enum(jobTabs).catch("all"),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});
export type JobListQuery = z.output<typeof jobListSchema>;

export const jobSteps = ["on_my_way", "in_progress", "completed"] as const;
export const statusSchema = z.object({
  id: z.uuid(),
  step: z.enum([...jobSteps, "canceled", "back"]),
  /** Another time than now, in the time zone of the company. */
  at: localTime.optional(),
});
