"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "kysely";
import { z } from "zod";
import { DbError } from "@/lib/db";
import { isBought } from "@/domain/blocks";
import { itemKinds, type ItemKind } from "@/schemas/job";
import { changeSchema, importSchema, priceItemSchema, type ImportInput } from "@/schemas/price";
import { MANAGERS, requireCompany } from "./context";
import { suggestPriceItems } from "./price";
import { errorCode, type ErrorCode, type FormState } from "./result";

export async function searchPrice(kind: ItemKind, text: string) {
  return suggestPriceItems(z.enum(itemKinds).parse(kind), z.string().max(300).parse(text));
}

export async function savePriceItem(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = priceItemSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { id, requestId, price, cost, new_category, kind, suppliers, ...item } = input.data;
  try {
    const saved = await db(async (q) => {
      if (new_category) {
        const same = await q
          .selectFrom("price_categories")
          .select("id")
          .where("company_id", "=", company.id)
          .where("kind", "=", kind)
          .where("deleted_at", "is", null)
          .where((e) => e(e.fn("lower", ["name"]), "=", new_category.toLowerCase()))
          .executeTakeFirst();
        item.category_id = (
          same ??
          (await q
            .insertInto("price_categories")
            .values({ company_id: company.id, kind, name: new_category, position: 1000 })
            .returning("id")
            .executeTakeFirstOrThrow())
        ).id;
      }
      const values = { ...item, price_cents: price };
      const row = id
        ? await q
            .updateTable("price_items")
            .set(values)
            .where("company_id", "=", company.id)
            .where("id", "=", id)
            .returning("id")
            .executeTakeFirst()
        : await q
            .insertInto("price_items")
            .values({ ...values, kind, company_id: company.id, request_id: requestId })
            .onConflict((c) => c.columns(["company_id", "request_id"]).doNothing())
            .returning("id")
            .executeTakeFirst();
      if (!row) return !id; // a repeated submit: saved already
      if (isBought(kind)) {
        const offers = JSON.stringify(suppliers.map((s) => ({ name: s.name, cost_cents: s.cost })));
        await sql`select set_item_suppliers(${company.id}, ${row.id}, ${offers})`.execute(q);
        // the cost is then the lowest of these prices, the database keeps it so
        if (suppliers.length) return true;
      }
      if (cost === null)
        await q.deleteFrom("price_item_costs").where("company_id", "=", company.id).where("price_item_id", "=", row.id).execute();
      else
        await q
          .insertInto("price_item_costs")
          .values({ price_item_id: row.id, company_id: company.id, cost_cents: cost })
          .onConflict((c) => c.column("price_item_id").doUpdateSet({ cost_cents: cost }))
          .execute();
      return true;
    });
    if (!saved) return { error: "not_found" };
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/price-book");
  redirect(`/price-book?kind=${kind}`);
}

export async function setPriceItemDeleted(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  const deleted_at = form.get("deleted") === "true" ? new Date().toISOString() : null;
  await db((q) => q.updateTable("price_items").set({ deleted_at }).where("company_id", "=", company.id).where("id", "=", id).execute());
  revalidatePath("/price-book");
}

export async function importPrices(input: ImportInput): Promise<{ added: number; updated: number } | { error: ErrorCode }> {
  const { db, company } = await requireCompany(MANAGERS);
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const rows = JSON.stringify(parsed.data.rows.map((row, n) => ({ ...row, n })));
  try {
    const result = await db((q) => sql<{ added: number; updated: number }>`select * from import_prices(${company.id}, ${parsed.data.kind}, ${rows})`.execute(q));
    revalidatePath("/price-book");
    return result.rows[0];
  } catch (error) {
    return { error: errorCode(error) };
  }
}

export async function changePrices(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = changeSchema.extend({ expected: z.coerce.number().int().min(0) }).safeParse(Object.fromEntries(form));
  if (!input.success || input.data.percent === undefined) return { error: "invalid" };
  const { kind, category, percent, round, expected } = input.data;
  try {
    await db((q) => sql`select * from change_prices(${company.id}, ${kind}, ${category ?? null}, ${percent}, ${Number(round)}, ${expected})`.execute(q));
  } catch (error) {
    return { error: errorCode(error) };
  }
  revalidatePath("/price-book");
  redirect(`/price-book?kind=${kind}`);
}

export async function saveCategory(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = z
    .object({ id: z.union([z.literal("").transform(() => null), z.uuid()]), kind: z.enum(itemKinds), name: z.string().trim().min(1).max(100) })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { id, kind, name } = input.data;
  try {
    await db<unknown>((q) =>
      id
        ? q.updateTable("price_categories").set({ name }).where("company_id", "=", company.id).where("id", "=", id).execute()
        : q.insertInto("price_categories").values({ company_id: company.id, kind, name, position: 1000 }).execute(),
    );
  } catch (error) {
    if (error instanceof DbError && error.code === "23505") return { error: "name_taken" };
    return { error: errorCode(error) };
  }
  revalidatePath("/price-book");
  return { ok: true };
}

export async function saveSupplier(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = z.object({ id: z.union([z.literal("").transform(() => null), z.uuid()]), name: z.string().trim().min(1).max(100) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { id, name } = input.data;
  try {
    await db<unknown>((q) =>
      id
        ? q.updateTable("suppliers").set({ name }).where("company_id", "=", company.id).where("id", "=", id).execute()
        : q.insertInto("suppliers").values({ company_id: company.id, name }).execute(),
    );
  } catch (error) {
    if (error instanceof DbError && error.code === "23505") return { error: "name_taken" };
    return { error: errorCode(error) };
  }
  revalidatePath("/price-book");
  return { ok: true };
}

/** Its prices leave the price list; jobs keep the name. */
export async function deleteSupplier(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  await db(async (q) => {
    await q.deleteFrom("price_item_suppliers").where("company_id", "=", company.id).where("supplier_id", "=", id).execute();
    await q.updateTable("suppliers").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute();
  });
  revalidatePath("/price-book");
}

/** Items of a removed category stay, without a category. */
export async function deleteCategory(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const id = z.uuid().parse(form.get("id"));
  await db(async (q) => {
    await q.updateTable("price_items").set({ category_id: null }).where("company_id", "=", company.id).where("category_id", "=", id).execute();
    await q.updateTable("price_categories").set({ deleted_at: new Date().toISOString() }).where("company_id", "=", company.id).where("id", "=", id).execute();
  });
  revalidatePath("/price-book");
}
