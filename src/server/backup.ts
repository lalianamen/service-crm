import "server-only";
import { getStore } from "@netlify/blobs";
import { env } from "@/lib/env";
import { requireCompany } from "./context";

/** Nightly copies: only their dates and sizes. The files hold every company, so nobody can download them here. */
export async function getBackups() {
  await requireCompany(["owner"]);
  if (!env.backup) return null;
  try {
    const store = getStore("backups");
    const { blobs } = await store.list();
    const names = blobs.map((b) => b.key).toSorted().toReversed();
    return await Promise.all(names.slice(0, 45).map(async (day) => ({ day, bytes: Number((await store.getMetadata(day))?.metadata.bytes ?? 0) })));
  } catch {
    // outside the hosting there is no such storage
    return null;
  }
}
