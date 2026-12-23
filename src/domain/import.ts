import { calculate, parseCents } from "./money";

export const importKinds = ["customers", "jobs", "estimates", "invoices", "payments"] as const;
export type ImportKind = (typeof importKinds)[number];

const person = ["customer_id", "name", "first_name", "last_name", "company", "phone", "phone2", "phone3", "email"] as const;
const place = ["address", "street", "unit", "city", "state", "zip"] as const;
const item = ["item_name", "item_description", "item_kind", "quantity", "price", "cost"] as const;
/** Fields a column of a file can be put into. */
export const importFields = {
  customers: [...person, ...place, "type", "source", "created", "terms"],
  jobs: ["number", ...person, ...place, "title", "status", "created", "scheduled", "completed", "total", "tax", "discount", "paid", "note", "tags", "source", ...item],
  estimates: ["number", ...person, ...place, "option", "title", "status", "created", "valid_until", "total", "tax", "discount", "note", ...item],
  invoices: ["number", "job_number", ...person, ...place, "title", "status", "date", "due", "total", "paid", "balance", "message"],
  payments: ["id", "invoice_number", "job_number", "date", "amount", "method", "note", "check_number"],
} as const satisfies Record<ImportKind, readonly string[]>;
export type ImportField = (typeof importFields)[ImportKind][number];
/** One of the group has to be chosen. */
export const requiredFields: Record<ImportKind, ImportField[][]> = {
  customers: [["name", "first_name", "last_name", "company", "phone"]],
  jobs: [["number"], ["name", "first_name", "last_name", "company", "customer_id", "phone"]],
  estimates: [["number"], ["name", "first_name", "last_name", "company", "customer_id", "phone"]],
  invoices: [["number"], ["total", "job_number"]],
  payments: [["amount"], ["date"], ["invoice_number", "job_number"]],
};
export type ImportRow = Partial<Record<ImportField, string>>;

/** "$1,234.50", "(50.00)" and "1234.5" in cents; undefined when it is not a sum. */
export function readMoney(text: string | undefined): number | null | undefined {
  const value = (text ?? "").trim();
  if (!value) return null;
  const negative = /^\(.*\)$|^-|^\$-/.test(value);
  const digits = value.replace(/[()$\s-]|USD/gi, "");
  // a comma before three digits separates thousands, as in American files
  const cents = parseCents(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(digits) ? digits.replaceAll(",", "") : digits);
  return typeof cents === "number" ? (negative ? -cents : cents) : undefined;
}

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** A date of an American file as "2026-01-31" or "2026-01-31T09:30" in local time; undefined when it is not a date. */
export function readDate(text: string | undefined): string | null | undefined {
  const value = (text ?? "").trim();
  if (!value) return null;
  const words = value.match(/^(?:[a-z]{3,9},?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(.*)$/i);
  const iso = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/);
  const us = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})(.*)$/);
  const [y, m, d, rest] = words
    ? [words[3], String(months.indexOf(words[1].toLowerCase()) + 1), words[2], words[4]]
    : iso ? [iso[1], iso[2], iso[3], iso[4]]
    : us ? [us[3].length === 2 ? `20${us[3]}` : us[3], us[1], us[2], us[4]] : [];
  if (!y) return undefined;
  const day = `${y}-${m!.padStart(2, "0")}-${d!.padStart(2, "0")}`;
  const parsed = new Date(`${day}T00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return undefined;
  const time = rest!.match(/(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?/i);
  if (!time) return day;
  const hour = (Number(time[1]) % (time[3] ? 12 : 24)) + (time[3]?.toLowerCase() === "pm" ? 12 : 0);
  return `${day}T${String(hour).padStart(2, "0")}:${time[2]}`;
}

/** "127-2" is the second part of document 127. */
export function readNumber(text: string | undefined) {
  const match = (text ?? "").trim().match(/^[^\d]{0,5}(\d{1,9})(?:-(\d{1,3}))?$/);
  return match && Number(match[1]) > 0 ? { number: Number(match[1]), part: match[2] ? Number(match[2]) : null } : null;
}

type Line = { name: string; quantity: number; price_cents: number };
/**
 * Makes the lines give exactly the total of the file. What the file does not explain becomes a line of its own,
 * so an old document never changes its sum.
 */
export function fitTotal<T extends Line>(lines: T[], total: number | null, tax: number, discount: number, extra: (name: string, cents: number) => T) {
  const all = lines.map((l) => ({ ...l, taxable: tax > 0, price_cents: Math.max(l.price_cents, 0) }));
  const sum = calculate(all, { type: "amount", value: 0 }, 0).subtotal;
  const wanted = total ?? sum - discount + tax;
  // what the lines should give before the discount and the tax
  const missing = wanted + discount - tax - sum;
  if (missing > 0) all.push({ ...extra(all.length ? "Other charges" : "Work", missing), taxable: tax > 0 });
  const off = discount + Math.max(-missing, 0);
  const base = sum + Math.max(missing, 0);
  const rate = tax > 0 && base > off ? Math.round((tax / (base - off)) * 100_000) / 1000 : 0;
  if (rate <= 100) {
    const result = calculate(all, { type: "amount", value: off }, rate);
    if (result.total === wanted) return { lines: all, discount: off, rate, totals: result };
  }
  const plain = [...all.map((l) => ({ ...l, taxable: false })), ...(tax > 0 ? [{ ...extra("Sales tax", tax), taxable: false }] : [])];
  return { lines: plain, discount: off, rate: 0, totals: calculate(plain, { type: "amount", value: off }, 0) };
}

export const jobStates = ["unscheduled", "scheduled", "in_progress", "completed", "canceled"] as const;
export const estimateStates = ["open", "won", "lost"] as const;
export const invoiceStates = ["draft", "sent", "void"] as const;
export const statesOf = { jobs: jobStates, estimates: estimateStates, invoices: invoiceStates } as const;

/** A first guess for a word of the file. The person sees every word on the screen and can change it. */
export function guessState(kind: keyof typeof statesOf, word: string): string {
  const w = word.toLowerCase();
  if (kind === "jobs") {
    if (/cancel/.test(w)) return "canceled";
    if (/unscheduled|needs|new/.test(w)) return "unscheduled";
    if (/complet|done|finish|paid|invoiced/.test(w)) return "completed";
    if (/progress|started|way/.test(w)) return "in_progress";
    return /schedul/.test(w) ? "scheduled" : "unscheduled";
  }
  if (kind === "estimates") return /won|approv|accept/.test(w) ? "won" : /lost|declin|reject|expire|cancel/.test(w) ? "lost" : "open";
  return /void|cancel/.test(w) ? "void" : /draft|unsent|not sent/.test(w) ? "draft" : "sent";
}
export function guessMethod(word: string | undefined) {
  const w = (word ?? "").toLowerCase();
  return /cash/.test(w) ? "cash" : /zelle/.test(w) ? "zelle" : /check|cheque/.test(w) ? "check" : /card|credit|visa|debit/.test(w) ? "card" : /ach|transfer|bank|wire/.test(w) ? "transfer" : "other";
}
