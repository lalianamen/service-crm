import "server-only";
import { notFound } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import { readShows } from "@/domain/blocks";
import { centsToInput } from "@/domain/money";
import { searchText } from "@/lib/phone";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import type { EstimateListQuery, Snapshot } from "@/schemas/document";
import type { JobInput } from "@/schemas/job";
import { MANAGERS, requireCompany } from "./context";
import { addressLine, getLogo, issuerOf, openLinks, optionOf, payerOf, revisionsOf } from "./documents";
import { addDays } from "./invoices";
import { itemsToInput, offOf } from "./job-input";
import type { Listed } from "./price";
import { templateItems } from "./templates";

export const ESTIMATE_PAGE = 25;
export const VALID_DAYS = 30;

export type EstimateRow = {
  id: string; number: number; title: string; outcome: "open" | "won" | "lost"; valid_until: string; created_at: string; customer_id: string; customer: string;
  address: string; options: number; sent: boolean; low_cents: number; high_cents: number; job_id: string | null; deleted_at: string | null;
  total: number; sum_cents: number;
};

export async function findEstimates(query: Partial<EstimateListQuery> & { customerId?: string }, limit = ESTIMATE_PAGE) {
  const { db, company } = await requireCompany(MANAGERS);
  const filter = JSON.stringify({
    tab: query.tab, q: (query.q && searchText(query.q)) || undefined, customer: query.customerId,
    from: query.from ? fromLocalInput(`${query.from}T00:00`, company.timezone) : undefined,
    to: query.to ? fromLocalInput(`${addDays(query.to, 1)}T00:00`, company.timezone) : undefined,
  });
  const { rows } = await db((q) => sql<EstimateRow>`select * from list_estimates(${company.id}, ${filter}::jsonb, ${limit}, ${((query.page ?? 1) - 1) * ESTIMATE_PAGE})`.execute(q));
  return { rows, total: rows[0]?.total ?? 0, sum: rows[0]?.sum_cents ?? 0 };
}

/** The estimate with its options and the document the way it would go out now. */
export async function getEstimate(id: string) {
  const { db, company } = await requireCompany(MANAGERS);
  if (!z.uuid().safeParse(id).success) notFound();
  const found = await db(async (q) => {
    const estimate = await q.selectFrom("estimates").selectAll().where("company_id", "=", company.id).where("id", "=", id).executeTakeFirst();
    if (!estimate) return null;
    const rows = await q
      .selectFrom("estimate_options as o")
      .leftJoin("jobs as j", "j.estimate_option_id", "o.id")
      .selectAll("o")
      .select(["j.id as job_id", "j.number as job_number"])
      .where("o.estimate_id", "=", id)
      .where("o.deleted_at", "is", null)
      .orderBy("o.position")
      .orderBy("o.created_at")
      .execute();
    const options = rows.map((o) => ({ ...o, status: o.status as "draft" | "sent" | "approved" | "declined", items: templateItems.parse(o.items) }));
    const customer = await q.selectFrom("customers").select("display_name").where("id", "=", estimate.customer_id).executeTakeFirstOrThrow();
    const snapshot: Snapshot = {
      kind: "estimate", number: estimate.number, title: estimate.title, ...(await issuerOf(q, estimate.issuer_id)),
      customer: await payerOf(q, company.id, estimate.customer_id), place: addressLine(estimate),
      date: toLocalInput(estimate.created_at, company.timezone).slice(0, 10), due_date: null, valid_until: estimate.valid_until, message: estimate.message,
      options: options.map((o) => optionOf({ id: o.id, name: o.name, items: o.items, off: o.blocks_off, discount: { type: o.discount_type, value: o.discount_value }, taxRate: o.tax_rate }, readShows(estimate.block_show))),
      payments: [],
    };
    const last = await q.selectFrom("document_revisions").select("version").where("estimate_id", "=", id).orderBy("version", "desc").limit(1)
      .select(sql<boolean>`snapshot = ${JSON.stringify(snapshot)}::jsonb`.as("same")).executeTakeFirst();
    return {
      ...estimate, outcome: estimate.outcome as EstimateRow["outcome"], options, customer: customer.display_name, snapshot,
      logo: await getLogo(q, snapshot.issuer.logo_id), revisions: await revisionsOf(q, "estimate", id), links: await openLinks(q, "estimate", id),
      changed: last ? !last.same : false,
      job: options.map((o) => o.job_id && { id: o.job_id, number: o.job_number! }).find(Boolean) || null,
    };
  });
  return found ?? notFound();
}
export type Estimate = Awaited<ReturnType<typeof getEstimate>>;
export type EstimateOption = Estimate["options"][number];

/** Fills the form with all the options of an estimate. In a copy they are new ones. */
export function estimateToInput(e: Estimate, copy: boolean, listed: Listed, workMode: JobInput["work_mode"]): JobInput {
  return {
    customer_id: e.customer_id, new_customer: null, title: e.title, work_mode: workMode,
    place: { street: e.street, unit: e.unit, city: e.city, state: e.state || "CA", zip: e.zip, note: e.address_note },
    scheduled: "", completed: "", paid: "", note: e.note, source: "", job_type: "", tags: "", asset_id: null, new_asset: null, callback_of: null, assignees: [],
    options: e.options.map((o) => ({
      id: copy ? null : o.id, name: o.name, off: offOf(o.blocks_off),
      discount_type: o.discount_type, discount: o.discount_value ? centsToInput(o.discount_value) : "", tax_rate: String(o.tax_rate),
      // the lines have no ids of their own; what was chosen for this estimate stays
      items: itemsToInput(o.items.map((i) => ({ ...i, id: "kept" })), listed, true).map((i) => ({ ...i, id: null })),
    })),
    show: readShows(e.block_show),
    estimate: { valid_until: e.valid_until, message: e.message, issuer_id: e.issuer_id },
  };
}
