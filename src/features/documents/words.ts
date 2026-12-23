import { formatCents } from "@/domain/money";
import type { Snapshot } from "@/schemas/document";
import type { ItemKind } from "@/schemas/job";

/** Documents for customers are in English, whatever language the interface is in. */
export const kindNames: Record<ItemKind, string> = { service: "Services", equipment: "Equipment", material: "Materials" };
const methods: Record<Snapshot["payments"][number]["method"], string> = { cash: "Cash", check: "Check", zelle: "Zelle", card: "Card", transfer: "Bank transfer", other: "Other" };
const paymentNames = { payment: "Payment", deposit: "Deposit", refund: "Refund" };

export const day = (iso: string) => new Date(`${iso}T00:00Z`).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
export const paymentName = (p: Snapshot["payments"][number]) => `${paymentNames[p.kind]}, ${methods[p.method]}, ${day(p.paid_on)}`;
export const paymentAmount = (p: Snapshot["payments"][number]) => (p.kind === "refund" ? formatCents(p.amount_cents) : `-${formatCents(p.amount_cents)}`);
export const titleOf = (s: Snapshot) => `${s.kind === "invoice" ? "Invoice" : "Estimate"} #${s.number}`;
export const quantityOf = (i: { quantity: number; unit?: string }) => [i.quantity, i.unit].filter(Boolean).join(" ");

export function dueOf(s: Snapshot) {
  const paid = s.payments.reduce((sum, p) => sum + (p.kind === "refund" ? -p.amount_cents : p.amount_cents), 0);
  return { paid, balance: Math.max((s.options[0]?.total ?? 0) - paid, 0) };
}
export const issuerLines = ({ issuer: i }: Snapshot) =>
  [i.legal_name !== i.name && i.legal_name, i.address, [i.phone, i.email].filter(Boolean).join(", "), i.website, i.license && `License #${i.license}`].filter((x): x is string => Boolean(x));
export const factsOf = (s: Snapshot) =>
  [
    [s.kind === "invoice" ? "Invoice date" : "Date", day(s.date)],
    ...(s.due_date ? [["Due date", day(s.due_date)]] : []),
    ...(s.valid_until ? [["Valid until", day(s.valid_until)]] : []),
  ] as [string, string][];
