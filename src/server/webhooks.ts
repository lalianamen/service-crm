import "server-only";
import { createHmac } from "node:crypto";
import { sql } from "kysely";
import { asUser } from "@/lib/db";
import { env } from "@/lib/env";

/** The secret is made from the key of the site, so there is nothing to steal from the database. */
export const webhookSecret = (id: string) => createHmac("sha256", env.authSecret).update(`webhook:${id}`).digest("hex");

type Due = { id: number; webhook_id: string; url: string; payload: object };

/**
 * Sends what is waiting. Runs after an answer to a person, so it never slows them down. A failed notice is
 * tried again up to 6 times with growing pauses, when somebody works in the CRM: there is no clock of its own,
 * because it would keep the free database awake.
 */
export async function deliverWebhooks() {
  try {
    const due = await asUser(null, async (q) => (await sql<Due>`select * from take_webhooks()`.execute(q)).rows);
    await Promise.all(due.map(async ({ id, webhook_id, url, payload }) => {
      const body = JSON.stringify(payload);
      const time = Math.floor(Date.now() / 1000);
      const signature = createHmac("sha256", webhookSecret(webhook_id)).update(`${time}.${body}`).digest("hex");
      const code = await fetch(url, {
        method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json", "User-Agent": "ServiceCRM", "X-CRM-Signature": `t=${time},v1=${signature}` },
      }).then((r) => r.status, () => 0);
      await asUser(null, (q) => sql`select finish_webhook(${id}, ${code})`.execute(q));
    }));
  } catch (error) {
    console.error("webhooks", error instanceof Error ? error.name : "unknown");
  }
}
