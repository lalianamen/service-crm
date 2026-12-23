import { calculate, parseCents, parseNumber, type Line } from "@/domain/money";
import { readDiscount, type ItemInput, type JobInput } from "@/schemas/job";

type Typed = { quantity: string; price: string; taxable: boolean };

/** Half-typed numbers count as nothing, so that the total is alive while typing. The server checks them strictly. */
const read = ({ quantity, price, taxable }: Typed): Line => ({
  quantity: quantity.trim() ? (parseNumber(quantity, 3) ?? 0) : 1,
  price_cents: parseCents(price) ?? 0,
  taxable,
});
export const readLine = (item: ItemInput): Line => ({ ...read(item), children: item.children.map(read) });

export const readTotals = (job: Pick<JobInput, "items" | "discount" | "discount_type" | "tax_rate">) =>
  calculate(job.items.map(readLine), { type: job.discount_type, value: readDiscount(job.discount_type, job.discount) ?? 0 }, parseNumber(job.tax_rate, 3) ?? 0);
