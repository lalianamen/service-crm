"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { itemKinds, type ItemKind } from "@/schemas/job";
import { priceItemSchema } from "@/schemas/price";
import { MANAGERS, requireCompany } from "./context";
import { suggestPriceItems } from "./price";
import { errorCode, type FormState } from "./result";

export async function searchPrice(kind: ItemKind, text: string) {
  return suggestPriceItems(z.enum(itemKinds).parse(kind), z.string().max(300).parse(text));
}

export async function savePriceItem(_: FormState, form: FormData): Promise<FormState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = priceItemSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "invalid" };
  const { id, requestId, price, cost, new_category, kind, ...item } = input.data;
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
