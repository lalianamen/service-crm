import { z } from "zod";
import { parseCents } from "@/domain/money";
import { itemKinds } from "./job";

const text = (max: number) => z.string().trim().max(max, "too_long");
const money = z.string().transform((value, ctx) => {
  const cents = parseCents(value);
  if (cents !== undefined && (cents ?? 0) <= 1_000_000_000) return cents;
  ctx.addIssue({ code: "custom", message: "bad_money" });
  return z.NEVER;
});

/** The form of the price list sends plain form data: a missing checkbox is "no". */
const flag = z.string().optional().transform((v) => v === "on");
export const priceItemSchema = z.object({
  id: z.union([z.literal("").transform(() => null), z.uuid()]),
  requestId: z.uuid(),
  kind: z.enum(itemKinds),
  category_id: z.union([z.literal("").transform(() => null), z.uuid()]),
  new_category: text(100),
  name: text(300).min(1),
  description: text(5000),
  code: text(100),
  unit: text(30),
  price: money,
  cost: money,
  taxable: flag,
  favorite: flag,
  /** The form sends the rows as JSON. */
  suppliers: z
    .string()
    .transform((value, ctx) => {
      try {
        return JSON.parse(value) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "invalid" });
        return z.NEVER;
      }
    })
    .pipe(z.array(z.object({ name: text(100).min(1), cost: money.pipe(z.number()) })).max(50)),
});

export const priceListSchema = z.object({
  kind: z.enum(itemKinds).catch("service"),
  q: z.string().trim().max(200).catch(""),
  category: z.uuid().optional().catch(undefined),
  filter: z.enum(["all", "no_price", "favorite", "deleted"]).catch("all"),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});
export type PriceListQuery = z.output<typeof priceListSchema>;

export const MAX_IMPORT = 5000;
const optional = (max: number) => z.string().trim().max(max).nullable();
const cents = z.number().int().min(0).max(1_000_000_000).nullable();
export const importSchema = z.object({
  kind: z.enum(itemKinds),
  rows: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(300), description: optional(5000), code: optional(100), unit: optional(30), category: optional(100), supplier: optional(100),
        price_cents: cents, cost_cents: cents,
      }),
    )
    .min(1)
    .max(MAX_IMPORT),
});
export type ImportInput = z.input<typeof importSchema>;

export const roundings = ["1", "100", "500", "1000"] as const;
export const changeSchema = z.object({
  kind: z.enum(itemKinds).catch("service"),
  category: z.uuid().optional().catch(undefined),
  percent: z.string().trim().regex(/^[+-]?\d{1,3}([.,]\d{1,2})?$/).transform((v) => Number(v.replace(",", "."))).refine((v) => v !== 0 && v >= -90 && v <= 500).optional().catch(undefined),
  round: z.enum(roundings).catch("100"),
});
