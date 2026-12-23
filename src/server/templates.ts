import "server-only";
import { z } from "zod";
import { itemKinds } from "@/schemas/job";
import { MANAGERS, requireCompany } from "./context";
import { itemsToInput } from "./job-input";
import { currentPrices } from "./price";

const line = { name: z.string(), quantity: z.number(), price_cents: z.number(), taxable: z.boolean() };
/** What is stored in job_templates.items. */
export const templateItems = z.array(
  z.object({
    ...line,
    kind: z.enum(itemKinds),
    description: z.string(),
    unit: z.string(),
    cost_cents: z.number().nullable(),
    supplier: z.string().default(""),
    price_item_id: z.string().nullable(),
    children: z.array(z.object(line)),
  }),
);

/** Templates ready for the form. An item of the price list comes with its price of today. */
export async function getTemplates() {
  const { db, company } = await requireCompany(MANAGERS);
  const rows = await db((q) =>
    q.selectFrom("job_templates").select(["id", "name", "items"]).where("company_id", "=", company.id).where("deleted_at", "is", null).orderBy("name").execute(),
  );
  const templates = rows.map((row) => ({ ...row, items: templateItems.parse(row.items) }));
  const listed = await currentPrices(templates.flatMap((x) => x.items.map((i) => i.price_item_id)));
  return {
    listed,
    templates: templates.map(({ id, name, items }) => ({
      id,
      name,
      items: itemsToInput(
        items.map((i) => ({ ...i, price_cents: (i.price_item_id && listed[i.price_item_id]?.price_cents) || i.price_cents })),
        listed,
        false,
      ),
    })),
  };
}
export type Template = Awaited<ReturnType<typeof getTemplates>>["templates"][number];
