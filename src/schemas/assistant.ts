import { z } from "zod";
import { itemKinds, type ItemKind } from "@/domain/blocks";

export const MAX_PHOTOS = 4;
/** Letters of one photo in base64: four of them fit into one request to the site. */
export const MAX_PHOTO = 900_000;

const said = z.string().trim().max(4000);
const photos = z.array(z.string().min(100).max(MAX_PHOTO).regex(/^[A-Za-z0-9+/]+=*$/)).max(MAX_PHOTOS);
const enough = (x: { text: string; photos: string[] }) => x.text.length >= 3 || x.photos.length > 0;

export const assistantInput = z.object({
  text: said,
  /** JPEG in base64. They are looked at and not kept. */
  photos,
  /** The block to fill; null is the whole document. */
  kind: z.enum(itemKinds).nullable(),
  /** Names of the lines that are there already, so they are not offered twice. */
  filled: z.array(z.string().max(300)).max(100),
  /** An estimate speaks of work to come, a job of work done. */
  planned: z.boolean(),
}).refine(enough);
export type AssistantInput = z.input<typeof assistantInput>;

/** The description of one line. */
export const descriptionInput = z.object({
  text: said,
  photos,
  kind: z.enum(itemKinds),
  name: z.string().trim().max(300),
  current: z.string().trim().max(5000),
  planned: z.boolean(),
}).refine((x) => enough(x) || x.current.length >= 3);
export type DescriptionInput = z.input<typeof descriptionInput>;

const seen = z.array(
  z.object({
    photo: z.number().describe("Number of the photo, from 1"),
    what: z.string().describe("In Russian: what is in the photo, a few words"),
    label: z.string().describe("Markings that are clearly readable, copied exactly: brand, model, serial, part number, ratings. Empty when there are none"),
    unclear: z.boolean().describe("true when an important marking is blurred, cut off or hidden"),
  }),
).describe("One entry for each photo; empty without photos");

/** What the model must answer with. It has no place for a price on purpose: prices come only from the price list. */
export const assistantReply = z.object({
  photos: seen,
  title: z.string().describe("Short professional job title in English, up to 80 characters"),
  summary: z.string().describe("One to three plain sentences in English for the customer"),
  summary_ru: z.string().describe("Exact Russian translation of summary, for checking"),
  items: z.array(
    z.object({
      kind: z.enum(itemKinds),
      name: z.string().describe("Line item name in professional English"),
      name_ru: z.string().describe("Russian translation of the name, for checking"),
      description: z.string().describe("Details that were said or read from a label, in English; empty when there are none"),
      term: z.string().describe("Only for a warranty: its term exactly as it was said, in English; otherwise empty"),
      quantity: z.number().nullable().describe("null when it was not said"),
      price_item: z.number().nullable().describe("Number of the same item in the price list; null unless the match is certain"),
      guess: z.boolean().describe("true when the item was recognized only by its look in a photo, not by words or a label"),
    }),
  ),
  missing: z.array(z.string()).describe("In Russian: facts worth adding that were not said, such as a model or a quantity"),
  question: z.string().describe("In Russian: one short question when the answer changes the lines; otherwise empty"),
});

export const descriptionReply = z.object({
  photos: seen,
  description: z.string().describe("The description in English, one thing on a line"),
  description_ru: z.string().describe("Exact Russian translation of the description, for checking"),
  question: z.string().describe("In Russian: one short question when the answer matters; otherwise empty"),
});

export type SeenPhoto = z.output<typeof seen>[number];
export type DraftItem = {
  kind: ItemKind;
  name: string;
  translation: string;
  description: string;
  /** Of a warranty. */
  term: string;
  /** null: not said, so one is assumed and marked. */
  quantity: number | null;
  /** Recognized only by its look. */
  guess: boolean;
  /** Numbers and codes in the text that the person did not say and no label shows. */
  doubts: string[];
};
