import { z } from "zod";
import { blockShows, itemKinds } from "@/domain/blocks";
import { parseCents, parseNumber } from "@/domain/money";

export { itemKinds, type ItemKind } from "@/domain/blocks";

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

const yearSchema = z.string().trim().transform((value, ctx) => {
  if (!value) return null;
  if (/^(19|20)\d\d$/.test(value)) return Number(value);
  ctx.addIssue({ code: "custom", message: "bad_year" });
  return z.NEVER;
});
/** What is repaired: an air conditioner, a car. */
export const assetFields = {
  name: text(200).min(1, "name_required"), model: text(200), serial: text(100), year: yearSchema, plate: text(20),
};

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
  /** Where it is bought, for equipment and materials. */
  supplier: text(100),
  price_item_id: z.uuid().nullable(),
  save_to_price: z.boolean(),
  children: z.array(childSchema).max(50),
});

/** The blocks with their lines and total. A job has one such set, an estimate one for each option. */
export const optionSchema = z
  .object({
    /** Of a saved option of an estimate. */
    id: z.uuid().nullable(),
    name: text(200),
    items: z.array(itemSchema).max(200),
    /** Blocks that are switched off: kept, but not counted and not in the document. */
    off: z.array(z.enum(itemKinds)),
    discount_type: z.enum(["amount", "percent"]),
    discount: z.string(),
    tax_rate: percent,
  })
  .superRefine((option, ctx) => {
    option.items.forEach((item, i) =>
      item.children.forEach((child, k) => {
        if (!child.name && child.price) ctx.addIssue({ code: "custom", path: ["items", i, "children", k, "name"], message: "name_required" });
      }),
    );
    if (readDiscount(option.discount_type, option.discount) === undefined)
      ctx.addIssue({ code: "custom", path: ["discount"], message: option.discount_type === "percent" ? "bad_percent" : "bad_money" });
  })
  .transform(({ discount, ...option }) => ({
    ...option,
    // always in one order, so that the same choice is not a change
    off: itemKinds.filter((kind) => option.off.includes(kind)),
    discount_value: readDiscount(option.discount_type, discount) ?? 0,
    items: option.items.map((item) => ({ ...item, children: item.children.filter((c) => c.name) })),
  }));

const show = z.enum(blockShows);
export const jobSchema = z
  .object({
    customer_id: z.uuid().nullable(),
    /** Someone new, typed right in the job. */
    new_customer: z.object({ name: text(200), phone: text(50), type: z.enum(["homeowner", "business"]) }).nullable(),
    title: text(300),
    work_mode: z.enum(["field", "shop"]),
    place: z.object({ street: text(300), unit: text(50), city: text(100), state: text(50), zip: text(20), note: text(1000) }),
    scheduled: localTime,
    /** How long the visit takes; empty: not said. */
    minutes: z.string().regex(/^\d{0,4}$/).default(""),
    /** Filled for a job that is done already. */
    completed: localTime,
    /** How a finished job was paid at once; empty: not paid yet. */
    paid: z.enum(["", "cash", "check", "zelle", "card", "transfer", "other"]),
    note: text(10_000),
    /** What was done, for the customer: printed on the invoice. */
    summary: text(5000).default(""),
    source: text(100),
    job_type: text(100),
    /** Typed with commas between them. */
    tags: text(500),
    asset_id: z.uuid().nullable(),
    new_asset: z.object({ ...assetFields }).nullable(),
    /** The request it came from. */
    lead_id: z.uuid().nullable().default(null),
    /** The job this visit returns to under warranty. */
    callback_of: z.uuid().nullable(),
    assignees: z.array(z.uuid()).max(50),
    options: z.array(optionSchema).min(1).max(10),
    /** What the customer sees of each block. */
    show: z.object({ service: show, equipment: show, material: show, warranty: show }),
    /** Only in an estimate. */
    estimate: z.object({ valid_until: z.iso.date("bad_date"), message: text(5000), issuer_id: z.uuid() }).nullable(),
  })
  .superRefine((job, ctx) => {
    if (!job.customer_id && !job.new_customer?.name && !job.new_customer?.phone)
      ctx.addIssue({ code: "custom", path: ["customer_id"], message: "customer_required" });
    if (job.new_customer?.phone && job.new_customer.phone.replace(/\D/g, "").length < 7)
      ctx.addIssue({ code: "custom", path: ["new_customer", "phone"], message: "bad_phone" });
    if (!job.place.street && (job.place.unit || job.place.city || job.place.zip))
      ctx.addIssue({ code: "custom", path: ["place", "street"], message: "street_required" });
  })
  .transform(({ tags, ...job }) => ({ ...job, tags: readTags(tags) }));

export const readTags = (value: string) => {
  const tags = new Map<string, string>();
  for (const tag of value.split(",").map((x) => x.trim().slice(0, 50))) if (tag && !tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  return [...tags.values()].slice(0, 20);
};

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
export type OptionInput = JobInput["options"][number];
export type OptionData = JobData["options"][number];
export type ItemInput = OptionInput["items"][number];

/** Empty blocks. The warranty waits switched off: not every work has one. */
export const emptyOption = (taxRate: number): OptionInput => ({ id: null, name: "", items: [], off: ["warranty"], discount_type: "amount", discount: "", tax_rate: String(taxRate) });

export const jobTabs = ["all", "open", "unscheduled", "scheduled", "active", "completed", "canceled", "deleted"] as const;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).catch("");
/** Stays as it was typed; a sum that cannot be read does not filter. */
const moneyFilter = z.string().max(20).refine((v) => parseCents(v) !== undefined).catch("");
export const jobListSchema = z.object({
  q: z.string().trim().max(200).catch(""),
  tab: z.enum(jobTabs).catch("all"),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
  from: day,
  to: day,
  person: z.uuid().or(z.literal("")).catch(""),
  min: moneyFilter,
  max: moneyFilter,
  source: z.string().max(100).catch(""),
  type: z.string().max(100).catch(""),
  tag: z.string().max(50).catch(""),
  callback: z.enum(["", "1"]).catch(""),
  pay: z.enum(["", "not_invoiced", "debt", "overdue", "paid"]).catch(""),
  sort: z.enum(["", "date", "sum", "customer"]).catch(""),
});
/** The part of the address a saved set keeps. */
export const jobFilterKeys = ["q", "tab", "from", "to", "person", "min", "max", "source", "type", "tag", "callback", "pay", "sort"] as const;
export function jobQueryString(query: Partial<JobListQuery>) {
  const params = new URLSearchParams();
  for (const key of jobFilterKeys) if (query[key] && query[key] !== "all") params.set(key, query[key]);
  return params.toString();
}
export type JobListQuery = z.output<typeof jobListSchema>;

export const pickedSchema = z.object({ job: z.uuid(), id: z.uuid(), picked: z.enum(["true", "false"]) });

export const jobSteps = ["on_my_way", "in_progress", "completed"] as const;
export const statusSchema = z.object({
  id: z.uuid(),
  step: z.enum([...jobSteps, "canceled", "back"]),
  /** Another time than now, in the time zone of the company. */
  at: localTime.optional(),
});
