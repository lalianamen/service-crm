import { calculate, parseCents, parseNumber, type Line } from "@/domain/money";
import { active } from "@/domain/blocks";
import { readDiscount, type ItemInput, type OptionInput } from "@/schemas/job";

type Typed = { quantity: string; price: string; taxable: boolean };

/** Half-typed numbers count as nothing, so that the total is alive while typing. The server checks them strictly. */
const read = ({ quantity, price, taxable }: Typed): Line => ({
  quantity: quantity.trim() ? (parseNumber(quantity, 3) ?? 0) : 1,
  price_cents: parseCents(price) ?? 0,
  taxable,
});
export const readLine = (item: ItemInput): Line => ({ ...read(item), children: item.children.map(read) });

export const readTotals = (option: Pick<OptionInput, "items" | "off" | "discount" | "discount_type" | "tax_rate">) =>
  calculate(active(option.items, option.off).map(readLine), { type: option.discount_type, value: readDiscount(option.discount_type, option.discount) ?? 0 }, parseNumber(option.tax_rate, 3) ?? 0);
