import { z } from "zod";
import { parseCents } from "@/domain/money";
import { itemKinds } from "./job";

const text = (max: number) => z.string().trim().max(max);
const day = z.iso.date();
const cents = z.number().int();

export const paymentMethods = ["cash", "check", "zelle", "card", "transfer", "other"] as const;
export type PaymentMethod = (typeof paymentMethods)[number];
export const payStatuses = ["not_invoiced", "unpaid", "partial", "overdue", "paid"] as const;
export type PayStatus = (typeof payStatuses)[number];

/** What a customer sees: no costs, no suppliers, no profit. The same shape goes to the screen, the PDF and the frozen copy. */
export const snapshotSchema = z.object({
  kind: z.enum(["invoice", "estimate"]),
  number: cents,
  title: z.string(),
  issuer: z.object({
    name: z.string(), legal_name: z.string(), address: z.string(), phone: z.string(), email: z.string(), website: z.string(),
    license: z.string(), logo_id: z.string().nullable(),
    /** Insurance, bonds and more licenses the owner chose to show, ready to print. Absent when there are none. */
    papers: z.array(z.string()).optional(),
  }),
  customer: z.object({ name: z.string(), address: z.string(), phone: z.string(), email: z.string() }),
  place: z.string(),
  date: day,
  due_date: day.nullable(),
  valid_until: day.nullable(),
  message: z.string(),
  terms: z.string(),
  thanks: z.string(),
  options: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      items: z.array(
        z.object({
          kind: z.enum(itemKinds), name: z.string(), description: z.string(), quantity: z.number(), unit: z.string(),
          /** null: the customer sees the line without its price */
          price_cents: cents.nullable(), total_cents: cents.nullable(),
          children: z.array(z.object({ name: z.string(), quantity: z.number(), total_cents: cents.nullable() })),
        }),
      ),
      subtotal: cents, discount: cents, tax: cents, tax_rate: z.number(), total: cents,
      /** The visible prices do not add up to the total, and the document says why. */
      partial: z.boolean().optional(),
    }),
  ),
  payments: z.array(z.object({ kind: z.enum(["payment", "deposit", "refund"]), method: z.enum(paymentMethods), amount_cents: cents, paid_on: day })),
});
export type Snapshot = z.output<typeof snapshotSchema>;

const id = z.uuid();
export const invoiceSchema = z
  .object({ id, invoice_date: day, due_date: day, message: text(5000) })
  .refine((v) => v.due_date >= v.invoice_date, { path: ["due_date"] });

const amount = z.string().transform((value, ctx) => {
  const parsed = parseCents(value);
  if (parsed && parsed > 0) return parsed;
  ctx.addIssue({ code: "custom", message: "bad_money" });
  return z.NEVER;
});
export const paymentSchema = z.object({
  job: id,
  requestId: id,
  kind: z.enum(["payment", "deposit"]),
  method: z.enum(paymentMethods),
  amount,
  paid_on: day,
  check_number: text(30).default(""),
  note: text(1000).default(""),
});
export const refundSchema = paymentSchema.omit({ kind: true }).extend({ refund_of: id });

export const sendSchema = z.object({ kind: z.enum(["invoice", "estimate"]), id, to: z.union([z.literal(""), z.email().max(320)]).default("") });

const listDay = day.or(z.literal("")).catch("");
export const invoiceTabs = ["all", "open", "overdue", "closed", "draft", "void"] as const;
export const invoiceListSchema = z.object({
  tab: z.enum(invoiceTabs).catch("all"), q: z.string().trim().max(200).catch(""), from: listDay, to: listDay,
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});
export type InvoiceListQuery = z.output<typeof invoiceListSchema>;
export const estimateTabs = ["all", "open", "won", "lost", "deleted"] as const;
export const estimateListSchema = invoiceListSchema.extend({ tab: z.enum(estimateTabs).catch("all") });
export type EstimateListQuery = z.output<typeof estimateListSchema>;
