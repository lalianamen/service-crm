import { z } from "zod";

export const fileStages = ["before", "after", "file"] as const;
export type FileStage = (typeof fileStages)[number];
export const MAX_FILE = 20 * 1024 * 1024;
export const MAX_PREVIEW = 300 * 1024;

/** No web pages, pictures with scripts or programs: they could do harm when opened. */
export const fileTypes: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", pdf: "application/pdf", txt: "text/plain", csv: "text/csv",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  mp4: "video/mp4", mov: "video/quicktime",
};
export const typeOf = (name: string) => fileTypes[name.split(".").pop()!.toLowerCase()];

export const uploadSchema = z.object({
  id: z.uuid(),
  jobId: z.uuid(),
  stage: z.enum(fileStages),
  name: z.string().trim().min(1).max(200),
  type: z.string().refine((type) => Object.values(fileTypes).includes(type)),
  size: z.number().int().min(1).max(MAX_FILE),
  /** Size of the small picture for the list. */
  preview: z.number().int().min(1).max(MAX_PREVIEW).nullable(),
});
export type UploadInput = z.input<typeof uploadSchema>;
