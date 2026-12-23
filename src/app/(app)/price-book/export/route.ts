import { getTranslations } from "next-intl/server";
import { csvResponse } from "@/lib/csv";
import { priceListSchema } from "@/schemas/price";
import { priceColumns } from "@/schemas/price-columns";
import { exportPriceItems } from "@/server/price";

/** One section of the price list as a file, with the same columns the import knows. */
export async function GET(request: Request) {
  const { kind } = priceListSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  const items = await exportPriceItems(kind);
  const t = await getTranslations("priceColumns");
  const dollars = (cents: number | null) => (cents === null ? null : cents / 100);
  return csvResponse(`price-${kind}`, [
    priceColumns.map((c) => t(c)),
    ...items.map((i) => [i.name, i.description, i.category, i.code, i.unit, dollars(i.price_cents), dollars(i.cost_cents)]),
  ]);
}
