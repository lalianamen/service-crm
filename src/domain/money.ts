/**
 * The only place that counts money. The form shows it, the server repeats it, documents will print it.
 * Money is whole cents. A quantity has up to three decimals, a tax rate too (9.75 means 9.75%).
 */

export type Line = { quantity: number; price_cents: number; taxable: boolean; children?: Line[] };
export type Discount = { type: "amount" | "percent"; /** cents, or hundredths of a percent */ value: number };
export type Totals = { subtotal: number; discount: number; taxable: number; tax: number; total: number };

/** a × b / c for whole numbers, half a cent goes up. BigInt: the product may not fit a usual number. */
function share(a: number, b: number, c: number) {
  if (c === 0) return 0;
  return Number((BigInt(a) * BigInt(b) * BigInt(2) + BigInt(c)) / BigInt(2 * c));
}
const thousandths = (value: number) => Math.round(value * 1000);

/** Parts of a line that count: its priced sub-lines, or the line itself when none of them has a price. */
export function parts(line: Line): Line[] {
  const priced = line.children?.filter((c) => c.price_cents > 0) ?? [];
  return priced.length ? priced : [line];
}
const amount = (line: Line) => share(thousandths(line.quantity), line.price_cents, 1000);
export const lineTotal = (line: Line) => parts(line).reduce((sum, part) => sum + amount(part), 0);

export function calculate(lines: Line[], discount: Discount, taxRate: number): Totals {
  const all = lines.flatMap(parts);
  const subtotal = all.reduce((sum, part) => sum + amount(part), 0);
  const taxableBefore = all.filter((part) => part.taxable).reduce((sum, part) => sum + amount(part), 0);
  const wanted = discount.type === "percent" ? share(subtotal, discount.value, 10_000) : discount.value;
  const off = Math.min(wanted, subtotal);
  const taxable = taxableBefore - share(off, taxableBefore, subtotal);
  const tax = share(taxable, thousandths(taxRate), 100_000);
  return { subtotal, discount: off, taxable, tax, total: subtotal - off + tax };
}

/** What is left to pay. Overpaid money is shown apart and never makes the balance negative. */
export function settle(total: number, paid: number, refunded: number) {
  const left = total - paid + refunded;
  const received = paid - refunded;
  return {
    balance: Math.max(left, 0),
    overpaid: Math.max(-left, 0),
    status: left <= 0 ? ("paid" as const) : received > 0 ? ("partial" as const) : ("unpaid" as const),
  };
}

/** Price growth over cost, in percent, and the share of the price that stays. */
export function margins(price: number, cost: number) {
  return {
    markup: cost > 0 ? ((price - cost) / cost) * 100 : null,
    margin: price > 0 ? ((price - cost) / price) * 100 : null,
  };
}

/** Reads "1,234.50", "$180", "343,49". Empty is null, nonsense is undefined. */
export function parseNumber(text: string, decimals: number): number | null | undefined {
  let clean = text.replace(/[\s$%]/g, "");
  if (!clean) return null;
  // "343,49" is a comma for cents, "1,234" and "1,234.50" are thousands
  if (/^\d+,\d{1,2}$/.test(clean)) clean = clean.replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(clean)) clean = clean.replaceAll(",", "");
  if (!new RegExp(`^(\\d+(\\.\\d{0,${decimals}})?|\\.\\d{1,${decimals}})$`).test(clean)) return undefined;
  return Number(clean);
}
export function parseCents(text: string) {
  const value = parseNumber(text, 2);
  return typeof value === "number" ? Math.round(value * 100) : value;
}

export const formatCents = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
/** For an input: "180", "343.49". */
export const centsToInput = (cents: number | null) => (cents === null ? "" : cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
