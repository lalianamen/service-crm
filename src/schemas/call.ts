import { z } from "zod";

export const lineLanguages = ["en", "es", "ru"] as const;
export type LineLanguage = (typeof lineLanguages)[number];

/** "(323) 555-0100" becomes "+13235550100". */
const phone = z.string().trim().transform((value, ctx) => {
  const digits = value.replace(/\D/g, "");
  const full = value.startsWith("+") ? `+${digits}` : digits.length === 10 ? `+1${digits}` : `+${digits}`;
  if (/^\+[1-9]\d{7,14}$/.test(full) && digits.length >= 10) return full;
  ctx.addIssue({ code: "custom", message: "bad_phone" });
  return z.NEVER;
});
export const lineSchema = z
  .object({
    number: phone, mode: z.enum(["forward", "assistant"]), language: z.enum(lineLanguages), about: z.string().trim().max(4000),
    forward_to: z.union([z.string().trim().length(0), phone]),
  })
  .refine((line) => (line.mode === "assistant" || line.forward_to) && line.forward_to !== line.number, { path: ["forward_to"], message: "bad_phone" });

export const callTurns = z.array(z.object({ who: z.enum(["caller", "assistant"]), text: z.string() }));
export type CallTurn = z.output<typeof callTurns>[number];

/** What is known from the talk so far. Kept after every phrase, so that a dropped call still leaves a lead. */
export const callDraft = z.object({
  name: z.string().describe("Name of the caller, empty until they say it"),
  address: z.string().describe("Address of the work, empty until they say it"),
  need: z.string().describe("In Russian, for the owner: what is wrong or what is wanted, with every detail that was said"),
  time: z.string().describe("In Russian: when it suits the caller, empty until they say it"),
});
export const callReply = z.object({
  say: z.string().describe("The next phrase, spoken aloud: one or two short sentences without lists or symbols"),
  next: z.enum(["listen", "transfer", "finish"]),
  known: callDraft,
});
export type CallDraft = z.output<typeof callDraft>;
