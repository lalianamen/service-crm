"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { webhookEvents } from "@/domain/webhooks";
import { requireCompany } from "./context";
import { errorCode, type FormState } from "./result";

export type KeyState = FormState & { key?: string };

export async function createApiKey(_: KeyState, form: FormData): Promise<KeyState> {
  const { db, company } = await requireCompany(["owner"]);
  const input = z.object({ name: z.string().trim().min(1).max(60), access: z.enum(["read", "write"]) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const key = `crm_${randomBytes(32).toString("base64url")}`;
  try {
    await db((q) =>
      q.insertInto("api_keys").values({
        company_id: company.id, name: input.data.name, prefix: key.slice(0, 10), can_write: input.data.access === "write",
        key_hash: createHash("sha256").update(key).digest("hex"),
      }).execute(),
    );
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/settings/api");
  return { key };
}

export async function revokeApiKey(form: FormData) {
  const { db, company } = await requireCompany(["owner"]);
  const id = z.uuid().parse(form.get("id"));
  await db((q) => q.updateTable("api_keys").set({ revoked_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/settings/api");
}

/** Only an address of the open internet: never a machine next to the server. */
const target = z.url({ protocol: /^https$/ }).max(1000).refine((value) => {
  const { hostname, username, port } = new URL(value);
  return !username && !port && /\.[a-z]{2,}$/i.test(hostname) && !/\.(local|localhost|internal|lan|home|arpa)$/i.test(hostname);
});

export async function addWebhook(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(["owner"]);
  const input = z.object({ url: target, events: z.array(z.enum(webhookEvents)).min(1) }).safeParse({ url: form.get("url"), events: form.getAll("events") });
  if (!input.success) return { error: "bad_webhook" };
  try {
    await db((q) => q.insertInto("webhooks").values({ company_id: company.id, ...input.data }).execute());
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/settings/api");
  return { ok: true };
}

export async function removeWebhook(form: FormData) {
  const { db, company } = await requireCompany(["owner"]);
  const id = z.uuid().parse(form.get("id"));
  await db((q) => q.updateTable("webhooks").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/settings/api");
}
