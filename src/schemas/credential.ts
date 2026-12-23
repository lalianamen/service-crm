import { z } from "zod";
import { parseCents } from "@/domain/money";

export const credentialKinds = ["license", "insurance", "bond", "other", "certificate"] as const;
export type CredentialKind = (typeof credentialKinds)[number];
/** Of a company. A certificate belongs to a person. */
export const companyKinds = ["license", "insurance", "bond", "other"] as const;

/** What is asked for each kind, in this order. */
export const credentialFields = {
  license: ["name", "paper_number", "class", "starts_on", "expires_on"],
  insurance: ["name", "provider", "paper_number", "starts_on", "expires_on", "amount_cents"],
  bond: ["provider", "paper_number", "amount_cents", "expires_on"],
  other: ["name", "paper_number", "provider", "starts_on", "expires_on"],
  certificate: ["name", "class", "paper_number", "starts_on", "expires_on"],
} as const satisfies Record<CredentialKind, readonly string[]>;
export type CredentialField = "name" | "paper_number" | "class" | "provider" | "starts_on" | "expires_on" | "amount_cents";

/** So many days before the end the owner and the office are reminded. */
export const REMIND_DAYS = 60;

const text = (max: number) => z.string().trim().max(max).default("");
const day = z.union([z.literal(""), z.iso.date()]).default("").transform((v) => v || null);

export const credentialSchema = z
  .object({
    name: text(200), paper_number: text(100), class: text(100), provider: text(200), note: text(2000),
    starts_on: day, expires_on: day,
    amount_cents: z.string().default("").transform((value, ctx) => {
      const cents = parseCents(value);
      if (cents === null || (cents !== undefined && cents >= 0 && cents <= 100_000_000_000)) return cents;
      ctx.addIssue({ code: "custom", message: "bad_money" });
      return z.NEVER;
    }),
    show_customer: z.literal("on").optional().transform(Boolean),
  })
  .refine((c) => c.name || c.paper_number || c.provider || c.class, "empty")
  .refine((c) => !c.starts_on || !c.expires_on || c.expires_on >= c.starts_on, "dates");
