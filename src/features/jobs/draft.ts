import type { JobInput } from "@/schemas/job";

/**
 * An unsaved new job stays on this device, so a closed tab loses nothing. It is removed after saving
 * and whenever someone opens the sign-in page: the next person on this device must not see it.
 */
const PREFIX = "crm-draft:";
export type Draft = { requestId: string; data: JobInput; customerName: string };

export const draftKey = (companyId: string, userId: string, done: boolean) => `${PREFIX}${companyId}:${userId}:${done ? "done" : "job"}`;
export const estimateDraftKey = (companyId: string, userId: string) => `${PREFIX}${companyId}:${userId}:estimate`;

export function readDraft(key: string): Draft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(key) ?? "null") as Draft | null;
    // an older version of the form is not restored
    return draft?.data?.place && typeof draft.data.paid === "string" && draft.data.show && (!draft.data.estimate || draft.data.estimate.issuer_id) && draft.data.options?.every((o) => Array.isArray(o.off) && Array.isArray(o.items)) ? draft : null;
  } catch {
    return null;
  }
}
export function writeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
  } catch {
    // a full or closed storage: the form works, only without a draft
  }
}
export function clearDrafts() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    // nothing is stored then
  }
}
