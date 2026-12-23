import "server-only";
import { notFound } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import type { Db } from "@/lib/db";
import type { ItemKind } from "@/schemas/job";
import type { PriceListQuery } from "@/schemas/price";
import { MANAGERS, requireCompany } from "./context";

export const PRICE_PAGE = 50;

/** What one supplier asks for an item. */
export type Offer = { supplier: string; cost_cents: number; priced_at: string };
/** Items of the price list as they are now. */
export type Listed = Record<string, { price_cents: number | null; suppliers: Offer[] }>;

/** The cheapest one first. */
const offers = sql<Offer[]>`coalesce((select json_agg(json_build_object('supplier', s.name, 'cost_cents', o.cost_cents, 'priced_at', o.priced_at)
  order by o.cost_cents, o.priced_at desc, lower(s.name)) from price_item_suppliers o join suppliers s on s.id = o.supplier_id
  where o.price_item_id = i.id), '[]')`.as("suppliers");

const wordsOf = (text: string) =>
  text.toLowerCase().split(/\s+/).filter(Boolean).map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);

function itemsOf(q: Db, companyId: string, kind: ItemKind, text: string) {
  let query = q
    .selectFrom("price_items as i")
    .leftJoin("price_item_costs as c", "c.price_item_id", "i.id")
    .leftJoin("price_categories as g", (join) => join.onRef("g.id", "=", "i.category_id").on("g.deleted_at", "is", null))
    .where("i.company_id", "=", companyId)
    .where("i.kind", "=", kind);
  for (const word of wordsOf(text))
    query = query.where((e) => e(sql`lower(concat_ws(' ', i.name, i.code, i.description, g.name))`, "like", word));
  return query;
}

export async function listPriceItems(query: PriceListQuery) {
  const { db, company } = await requireCompany(MANAGERS);
  return db(async (q) => {
    const rows = await itemsOf(q, company.id, query.kind, query.q)
      .where("i.deleted_at", query.filter === "deleted" ? "is not" : "is", null)
      .$if(query.filter === "no_price", (e) => e.where("i.price_cents", "is", null))
      .$if(query.filter === "favorite", (e) => e.where("i.favorite", "=", true))
      .$if(Boolean(query.category), (e) => e.where("i.category_id", "=", query.category!))
      .select(["i.id", "i.name", "i.code", "i.description", "i.unit", "i.price_cents", "i.favorite", "i.deleted_at", "c.cost_cents", "g.name as category"])
      .select(offers)
      .select(sql<number>`count(*) over ()`.as("total"))
      .orderBy(sql`lower(i.name)`)
      .orderBy("i.id")
      .limit(PRICE_PAGE)
      .offset((query.page - 1) * PRICE_PAGE)
      .execute();
    return { rows, total: rows[0]?.total ?? 0, categories: await categoriesOf(q, company.id, query.kind) };
  });
}

/** The whole section, for a file. */
export async function exportPriceItems(kind: ItemKind) {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) =>
    itemsOf(q, company.id, kind, "")
      .where("i.deleted_at", "is", null)
      .select(["i.name", "i.description", "i.code", "i.unit", "i.price_cents", "c.cost_cents", "g.name as category"])
      .select(offers)
      .orderBy(sql`lower(i.name)`)
      .execute(),
  );
}

export async function previewChange({ kind, category, percent, round }: { kind: ItemKind; category?: string; percent: number; round: string }) {
  const { db, company } = await requireCompany(MANAGERS);
  const { rows } = await db((q) =>
    sql<{ id: string; name: string; old_cents: number; new_cents: number }>`select * from change_prices(${company.id}, ${kind}, ${category ?? null}, ${percent}, ${Number(round)})`.execute(q),
  );
  return rows;
}

function categoriesOf(q: Db, companyId: string, kind: ItemKind) {
  return q
    .selectFrom("price_categories")
    .select(["id", "name"])
    .where("company_id", "=", companyId)
    .where("kind", "=", kind)
    .where("deleted_at", "is", null)
    .orderBy("position")
    .orderBy("name")
    .execute();
}
export async function getCategories(kind: ItemKind) {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) => categoriesOf(q, company.id, kind));
}

export async function getPriceItem(id: string) {
  const { db, company } = await requireCompany(MANAGERS);
  if (!z.uuid().safeParse(id).success) notFound();
  const item = await db((q) =>
    q
      .selectFrom("price_items as i")
      .leftJoin("price_item_costs as c", "c.price_item_id", "i.id")
      .selectAll("i")
      .select("c.cost_cents")
      .select(offers)
      .where("i.company_id", "=", company.id)
      .where("i.id", "=", id)
      .executeTakeFirst(),
  );
  return item ?? notFound();
}

export type PriceSuggestion = {
  id: string;
  name: string;
  description: string;
  unit: string;
  price_cents: number | null;
  cost_cents: number | null;
  taxable: boolean;
  suppliers: Offer[];
};

export async function getSuppliers() {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) =>
    q
      .selectFrom("suppliers as s")
      .select(["s.id", "s.name"])
      .select((e) => e.selectFrom("price_item_suppliers as o").whereRef("o.supplier_id", "=", "s.id").select(e.fn.countAll<number>().as("n")).as("items"))
      .where("s.company_id", "=", company.id)
      .where("s.deleted_at", "is", null)
      .orderBy(sql`lower(s.name)`)
      .execute(),
  );
}

/** For a block of a job: favorites, then recently used. Not an action by itself, see price-actions. */
export async function suggestPriceItems(kind: ItemKind, text: string): Promise<PriceSuggestion[]> {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) =>
    itemsOf(q, company.id, kind, text)
      .where("i.deleted_at", "is", null)
      .select(["i.id", "i.name", "i.description", "i.unit", "i.price_cents", "i.taxable", "c.cost_cents"])
      .select(offers)
      .orderBy("i.favorite", "desc")
      .orderBy("i.last_used_at", (o) => o.desc().nullsLast())
      .orderBy(sql`lower(i.name)`)
      .limit(8)
      .execute(),
  );
}

/** The whole price list for the assistant, the favourites and the recently used first when it is a long one, or only these items. */
export async function priceItemsFor(ids?: string[]) {
  const { db, company } = await requireCompany(MANAGERS);
  return db((q) =>
    q
      .selectFrom("price_items as i")
      .leftJoin("price_item_costs as c", "c.price_item_id", "i.id")
      .where("i.company_id", "=", company.id)
      .where("i.deleted_at", "is", null)
      .$if(ids !== undefined, (e) => e.where(sql<boolean>`i.id = any(${ids}::uuid[])`))
      .select(["i.id", "i.kind", "i.name", "i.description", "i.unit", "i.price_cents", "i.taxable", "c.cost_cents"])
      .select(offers)
      .orderBy("i.favorite", "desc")
      .orderBy("i.last_used_at", (o) => o.desc().nullsLast())
      .orderBy("i.id")
      .limit(800)
      .execute(),
  );
}

/** These items in the price list now. Removed items are left out. */
export async function currentPrices(ids: (string | null)[]): Promise<Listed> {
  const { db, company } = await requireCompany(MANAGERS);
  const wanted = ids.filter((id) => id !== null);
  if (!wanted.length) return {};
  const rows = await db((q) =>
    q
      .selectFrom("price_items as i")
      .select(["i.id", "i.price_cents"])
      .select(offers)
      .where("i.company_id", "=", company.id)
      .where("i.deleted_at", "is", null)
      .where("i.id", "in", wanted)
      .execute(),
  );
  return Object.fromEntries(rows.map(({ id, ...item }) => [id, item]));
}
