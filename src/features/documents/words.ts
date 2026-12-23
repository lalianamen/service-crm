import { formatCents } from "@/domain/money";
import type { Snapshot } from "@/schemas/document";
import type { ItemKind } from "@/schemas/job";

/** Documents for customers are in English, whatever language the interface is in. */
export const kindNames: Record<ItemKind, string> = { service: "Labor", equipment: "Equipment", material: "Materials", warranty: "Warranty" };
const methods: Record<Snapshot["payments"][number]["method"], string> = { cash: "Cash", check: "Check", zelle: "Zelle", card: "Card", transfer: "Bank transfer", other: "Other" };
const paymentNames = { payment: "Payment", deposit: "Deposit", refund: "Refund" };

export const day = (iso: string) => new Date(`${iso}T00:00Z`).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
export const paymentName = (p: Snapshot["payments"][number]) => `${paymentNames[p.kind]}, ${methods[p.method]}, ${day(p.paid_on)}`;
export const paymentAmount = (p: Snapshot["payments"][number]) => (p.kind === "refund" ? formatCents(p.amount_cents) : `-${formatCents(p.amount_cents)}`);
export const titleOf = (s: Snapshot) => `${s.kind === "invoice" ? "Invoice" : "Estimate"} #${s.number}`;
export const quantityOf = (i: { quantity: number; unit?: string }) => [i.quantity, i.unit].filter(Boolean).join(" ");

type Item = Snapshot["options"][number]["items"][number];
/** The line under a name: how many and for how much each, without the price where it is not shown. A warranty has a term instead. */
export function detailOf(item: Item) {
  if (item.kind === "warranty") return item.unit && `Term: ${item.unit}`;
  if (item.quantity === 1 && !item.unit) return "";
  return item.price_cents === null ? `Qty: ${quantityOf(item)}` : `${quantityOf(item)} × ${formatCents(item.price_cents)}`;
}
/** A free warranty says nothing about money. */
export const amountOf = (item: Item) => (item.total_cents === null || (item.kind === "warranty" && !item.total_cents) ? "" : formatCents(item.total_cents));
/** Under the blocks when the visible prices are not the whole price. */
export const PARTIAL = "The total is the full price of this project. Some work and items are included in it without a separate price.";
/** What the visible prices add up to. */
export const shownSum = (option: Snapshot["options"][number]) => option.items.reduce((sum, i) => sum + (i.total_cents ?? 0), 0);

export function dueOf(s: Snapshot) {
  const paid = s.payments.reduce((sum, p) => sum + (p.kind === "refund" ? -p.amount_cents : p.amount_cents), 0);
  return { paid, balance: Math.max((s.options[0]?.total ?? 0) - paid, 0) };
}
export const issuerLines = ({ issuer: i }: Snapshot) =>
  [i.legal_name !== i.name && i.legal_name, i.address, [i.phone, i.email].filter(Boolean).join(", "), i.website, i.license && `License #${i.license}`, ...(i.papers ?? [])].filter((x): x is string => Boolean(x));
export const factsOf = (s: Snapshot) =>
  [
    [s.kind === "invoice" ? "Invoice date" : "Date", day(s.date)],
    ...(s.due_date ? [["Due date", day(s.due_date)]] : []),
    ...(s.valid_until ? [["Valid until", day(s.valid_until)]] : []),
  ] as [string, string][];
