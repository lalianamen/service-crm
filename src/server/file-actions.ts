"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { signedUrl, storedSize } from "@/lib/storage";
import { uploadSchema, type UploadInput } from "@/schemas/file";
import { requireCompany } from "./context";
import { fileKey } from "./files";
import { errorCode, type ErrorCode } from "./result";

const MAX_FILES = 200;
type Links = { file: string; preview: string | null };

/** Step 1: the database checks that the person may add files to this job, then the browser gets links for exactly these bytes. */
export async function startUpload(input: UploadInput): Promise<{ links: Links } | { error: ErrorCode }> {
  const { db, company } = await requireCompany();
  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) return { error: "bad_file" };
  const { id, jobId, stage, name, type, size, preview } = parsed.data;
  try {
    const full = await db(async (q) => {
      const { count } = await q
        .selectFrom("job_files")
        .select((e) => e.fn.countAll<number>().as("count"))
        .where("job_id", "=", jobId)
        .where("deleted_at", "is", null)
        .executeTakeFirstOrThrow();
      if (count >= MAX_FILES) return true;
      await q
        .insertInto("job_files")
        .values({ id, company_id: company.id, job_id: jobId, stage, name, content_type: type, size_bytes: size, has_preview: preview !== null })
        .execute();
      return false;
    });
    if (full) return { error: "too_many_files" };
  } catch (error) {
    return { error: errorCode(error) };
  }
  const link = (key: string, contentType: string, bytes: number) =>
    signedUrl("PUT", key, 600, { headers: { "content-type": contentType, "content-length": String(bytes) } });
  const key = fileKey(company.id, id);
  return { links: { file: await link(key, type, size), preview: preview ? await link(`${key}-s`, "image/jpeg", preview) : null } };
}

/** Step 2: the file appears in the job only when the storage really has it. */
export async function finishUpload(id: string): Promise<{ error?: ErrorCode }> {
  const { db, company } = await requireCompany();
  const fileId = z.uuid().parse(id);
  const find = () =>
    db((q) => q.selectFrom("job_files").select(["size_bytes", "has_preview"]).where("company_id", "=", company.id).where("id", "=", fileId).executeTakeFirst());
  const file = await find();
  if (!file) return { error: "not_found" };
  const key = fileKey(company.id, fileId);
  const [size, preview] = await Promise.all([storedSize(key), file.has_preview ? storedSize(`${key}-s`) : 1]).catch(() => [null, null]);
  if (size !== file.size_bytes || !preview) return { error: "upload_failed" };
  await db((q) => q.updateTable("job_files").set({ ready: true }).where("company_id", "=", company.id).where("id", "=", fileId).execute());
  revalidatePath("/jobs/[id]", "page");
  return {};
}

export async function deleteFile(form: FormData) {
  const { db, company } = await requireCompany();
  const id = z.uuid().parse(form.get("id"));
  await db((q) =>
    q.updateTable("job_files").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute(),
  );
  revalidatePath("/jobs/[id]", "page");
}
