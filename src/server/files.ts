import "server-only";
import { z } from "zod";
import { signedUrl } from "@/lib/storage";
import { requireCompany } from "./context";

/** Made of ids only: nothing typed by a person gets into the address. */
export const fileKey = (companyId: string, id: string) => `${companyId}/${id}`;

/** Files of a job the person may see; the database leaves out the rest. */
export async function getJobFiles(jobId: string) {
  const { db, company, user } = await requireCompany();
  const files = await db((q) =>
    q
      .selectFrom("job_files")
      .select(["id", "stage", "name", "content_type", "has_preview", "created_by"])
      .where("company_id", "=", company.id)
      .where("job_id", "=", jobId)
      .where("ready", "=", true)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      .orderBy("id")
      .execute(),
  );
  return files.map(({ created_by, ...file }) => ({ ...file, mine: company.role !== "technician" || created_by === user.id }));
}
export type JobFile = Awaited<ReturnType<typeof getJobFiles>>[number];

/** A link to the bytes for five minutes, or null when the person has no right to this file. */
export async function fileLink(id: string, preview: boolean) {
  if (!z.uuid().safeParse(id).success) return null;
  const { db, company } = await requireCompany();
  const file = await db((q) =>
    q
      .selectFrom("job_files")
      .select(["name", "content_type", "has_preview"])
      .where("company_id", "=", company.id)
      .where("id", "=", id)
      .where("ready", "=", true)
      .where("deleted_at", "is", null)
      .executeTakeFirst(),
  );
  if (!file || (preview && !file.has_preview)) return null;
  const inline = preview || /^(image|video)\//.test(file.content_type) || file.content_type === "application/pdf";
  return signedUrl("GET", fileKey(company.id, id) + (preview ? "-s" : ""), 300, inline ? {} : { name: file.name });
}
