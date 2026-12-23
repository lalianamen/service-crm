import { z } from "zod";
import { parseCents } from "@/domain/money";
import { industries } from "@/presets";

const text = (max: number) => z.string().trim().max(max);

export const newCompanySchema = z.object({
  name: text(200).min(1),
  industry: z.enum(industries),
  requestId: z.uuid(),
});

export const companySchema = z.object({
  name: text(200).min(1),
  legal_name: text(200),
  industry: z.enum(industries),
  work_mode: z.enum(["field", "shop"]),
  street: text(300),
  unit: text(50),
  city: text(100),
  state: text(50),
  zip: text(20),
  phone: text(50),
  email: z.union([z.literal(""), z.email().max(320)]),
  website: text(300),
  license_number: text(50),
  thank_you_text: text(2000),
  terms_text: text(10000),
  default_tax_rate: z
    .string()
    .trim()
    .transform((v) => v.replace(",", ".") || "0")
    .pipe(z.string().regex(/^\d{1,3}(\.\d{1,3})?$/))
    .transform(Number)
    .pipe(z.number().max(100)),
  warn_limit_cents: z.string().transform((value, ctx) => {
    const cents = value.trim() ? parseCents(value) : 0;
    if (typeof cents === "number" && cents >= 0) return cents;
    ctx.addIssue({ code: "custom", message: "bad_money" });
    return z.NEVER;
  }),
});

/** A company over the base of another one: only what stands in documents. */
export const issuerSchema = companySchema.omit({ industry: true, work_mode: true, default_tax_rate: true, warn_limit_cents: true });
export const newIssuerSchema = newCompanySchema.omit({ industry: true });

export const invitationSchema = z.object({
  role: z.enum(["office", "technician"]),
  label: text(100),
});
export const memberRoleSchema = z.object({
  id: z.uuid(),
  role: z.enum(["owner", "office", "technician"]),
});
