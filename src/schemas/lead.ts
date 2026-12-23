import { z } from "zod";

const text = (max: number) => z.string().trim().max(max, "too_long").default("");

export const leadSchema = z
  .object({ name: text(200), phone: text(50), email: z.union([z.literal(""), z.email("bad_email").max(320)]).default(""), address: text(500), note: text(10_000), source: text(100) })
  .refine((lead) => lead.name || lead.phone || lead.email, { path: ["name"], message: "name_company_or_phone_required" });

export const leadTabs = ["open", "converted", "lost", "all"] as const;
export const leadListSchema = z.object({
  tab: z.enum(leadTabs).catch("open"),
  q: z.string().trim().max(200).catch(""),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type LeadListQuery = z.output<typeof leadListSchema>;
