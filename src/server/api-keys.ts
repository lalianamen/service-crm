import "server-only";
import { requireCompany } from "./context";
import { webhookSecret } from "./webhooks";

export async function getConnections() {
  const { db, company } = await requireCompany(["owner"]);
  return db(async (q) => {
    const keys = await q.selectFrom("api_keys").select(["id", "name", "prefix", "can_write", "created_at", "last_used_at"])
      .where("company_id", "=", company.id).where("revoked_at", "is", null).orderBy("created_at", "desc").execute();
    const hooks = await q.selectFrom("webhooks as w").select(["w.id", "w.url", "w.events"])
      .select((e) => [
        e.selectFrom("webhook_deliveries as d").select("d.code").whereRef("d.webhook_id", "=", "w.id").where("d.code", "is not", null).orderBy("d.id", "desc").limit(1).as("code"),
        e.selectFrom("webhook_deliveries as d").select((x) => x.fn.countAll<number>().as("n")).whereRef("d.webhook_id", "=", "w.id").where("d.delivered_at", "is", null).as("waiting"),
      ])
      .where("w.company_id", "=", company.id).where("w.deleted_at", "is", null).orderBy("w.created_at").execute();
    return { keys, hooks: hooks.map((h) => ({ ...h, secret: webhookSecret(h.id) })) };
  });
}
