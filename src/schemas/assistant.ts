import { z } from "zod";
import type { ItemKind } from "./job";

export const assistantInput = z.object({
  text: z.string().trim().min(3).max(4000),
  /** An estimate speaks of work to come, a job of work done. */
  planned: z.boolean(),
});

/** What the model must answer with. It has no place for a price on purpose: prices come only from the price list. */
export const assistantReply = z.object({
  title: z.string().describe("Short professional job title in English, up to 80 characters"),
  summary: z.string().describe("One to three plain sentences in English for the customer"),
  summary_ru: z.string().describe("Exact Russian translation of summary, for checking"),
  items: z.array(
    z.object({
      // no warranty: what is promised to a customer is written by the owner only
      kind: z.enum(["service", "equipment", "material"]),
      name: z.string().describe("Line item name in professional English"),
      name_ru: z.string().describe("Russian translation of the name, for checking"),
      description: z.string().describe("Details that were said, in English; empty when there are none"),
      quantity: z.number().nullable().describe("null when it was not said"),
      price_item: z.number().nullable().describe("Number of the same item in the price list; null unless the match is certain"),
    }),
  ),
  missing: z.array(z.string()).describe("In Russian: facts worth adding that were not said, such as a model or a quantity"),
});

export type DraftItem = {
  kind: ItemKind;
  name: string;
  translation: string;
  description: string;
  /** null: not said, so one is assumed and marked. */
  quantity: number | null;
  /** Numbers and codes in the text that the person did not say. */
  doubts: string[];
};
