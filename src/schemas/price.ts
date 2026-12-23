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
});

export const priceListSchema = z.object({
  kind: z.enum(itemKinds).catch("service"),
  q: z.string().trim().max(200).catch(""),
  category: z.uuid().optional().catch(undefined),
  filter: z.enum(["all", "no_price", "favorite", "deleted"]).catch("all"),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});
export type PriceListQuery = z.output<typeof priceListSchema>;
