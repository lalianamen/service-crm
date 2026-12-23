import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "kysely";
import { z } from "zod";
import { active, type Shows } from "@/domain/blocks";
import { calculate, lineTotal, type Discount, type Line } from "@/domain/money";
import { asUser, type Db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatPhone } from "@/lib/phone";
import { snapshotSchema, type Snapshot } from "@/schemas/document";
import type { ItemKind } from "@/schemas/job";
import { MANAGERS, requireCompany } from "./context";
import { todayIn } from "./invoices";

export const LINK_DAYS = 180;

type Address = { street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null };
export const addressLine = (a: Address | undefined) =>
  a?.street ? [a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";

/** Companies whose name a document may carry: this one, those added to its base, and other own companies. */
export async function getIssuers() {
  const { db, company, companies } = await requireCompany(MANAGERS);
  const added = await db((q) => q.selectFrom("companies").select(["id", "name"]).where("base_id", "=", company.id).orderBy("created_at").execute());
  const others = companies.filter((c) => c.id !== company.id && MANAGERS.includes(c.role));
  return [company, ...added, ...others].map(({ id, name }) => ({ id, name }));
}

type Paper = { kind: string; name: string; paper_number: string; class: string; provider: string; expires_on: string | null };
const numberOf = (x: Paper) => (x.class && x.paper_number ? `${x.paper_number} (${x.class})` : x.paper_number || x.class);
/** Classes of the California contractors board: only its licenses can be checked on its site. */
const CSLB_CLASS = /^(A|B|B-?2|C-?\d{1,2}|D-?\d{1,2})$/i;
/** One line at the end of the document, in English like all of it: enough to check the paper with the one who gave it. */
function paperLine(x: Paper, state: string | null) {
  const name = x.name || { license: "License", insurance: "Insurance", bond: "Bond" }[x.kind] || "";
  const number = numberOf(x) && `${x.kind === "insurance" ? "policy " : ""}${x.paper_number ? "#" : ""}${numberOf(x)}`;
  return [
    ...(x.kind === "insurance" ? [name, x.provider, number] : [[name, number].filter(Boolean).join(" "), x.provider]),
    x.expires_on && `valid until ${new Date(`${x.expires_on}T00:00Z`).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })}`,
    x.kind === "license" && x.paper_number && state?.toUpperCase() === "CA" && x.class.split(/[\s,/]+/).some((c) => CSLB_CLASS.test(c)) && "check it at cslb.ca.gov",
  ].filter(Boolean).join(", ");
}

export async function issuerOf(q: Db, id: string) {
  const c = await q.selectFrom("companies").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
  const shown = await q
    .selectFrom("credentials").select(["kind", "name", "paper_number", "class", "provider", "expires_on"])
    .where("issuer_id", "=", id).where("deleted_at", "is", null).where("show_customer", "=", true)
    // what has ended is not shown to a customer; the owner is reminded on the home page
    .where((e) => e.or([e("expires_on", "is", null), e("expires_on", ">=", todayIn(c.timezone))]))
    .orderBy("created_at").orderBy("id").execute();
  const license = shown.find((x) => x.kind === "license" && x.paper_number);
  const papers = shown.map((x) => paperLine(x, c.state)).filter(Boolean);
  return {
    issuer: {
      name: c.name, legal_name: c.legal_name ?? "", address: addressLine(c), phone: c.phone ? formatPhone(c.phone) : "", email: c.email ?? "",
      website: c.website ?? "", license: license ? numberOf(license) : "", logo_id: c.logo_id, ...(papers.length ? { papers } : {}),
    },
    terms: c.terms_text ?? "",
    thanks: c.thank_you_text ?? "",
  };
}

/** Who pays: the customer, or the one the customer's bills go to. A business is billed at its office. */
export async function payerOf(q: Db, companyId: string, customerId: string): Promise<Snapshot["customer"]> {
  const customers = q.selectFrom("customers").where("company_id", "=", companyId);
  const customer = await customers.select("bills_to_customer_id").where("id", "=", customerId).executeTakeFirstOrThrow();
  const id = customer.bills_to_customer_id ?? customerId;
  const payer = await customers.select("display_name").where("id", "=", id).executeTakeFirstOrThrow();
  const contacts = await q
    .selectFrom("customer_contacts")
    .select(["type", "value"])
    .where("customer_id", "=", id)
    .where("deleted_at", "is", null)
    .orderBy("is_primary", "desc")
    .orderBy("created_at")
    .execute();
  const address = await q
    .selectFrom("addresses")
    .select(["street", "unit", "city", "state", "zip"])
    .where("customer_id", "=", id)
    .where("deleted_at", "is", null)
    .orderBy("is_office", "desc")
    .orderBy("created_at")
    .executeTakeFirst();
  const phone = contacts.find((c) => c.type === "phone")?.value;
  return { name: payer.display_name, address: addressLine(address), phone: phone ? formatPhone(phone) : "", email: contacts.find((c) => c.type === "email")?.value ?? "" };
}

type Item = Omit<Line, "children"> & { kind: ItemKind; name: string; description: string; unit: string; children: { name: string; quantity: number; price_cents: number; taxable: boolean }[] };

type Blocks = { id: string; name: string; items: Item[]; off: string[]; discount: Discount; taxRate: number };

/**
 * Names the fields one by one, so nothing about costs or suppliers can slip into a customer's document.
 * A hidden block and a price that is not shown never leave the server either; the total always counts everything.
 */
export function optionOf({ id, name, items, off, discount, taxRate }: Blocks, shows: Shows): Snapshot["options"][number] {
  const counted = active(items, off);
  const { subtotal, discount: less, tax, total } = calculate(counted, discount, taxRate);
  const unseen = counted.some((item) => shows[item.kind] !== "prices" && lineTotal(item) > 0);
  return {
    id, name, subtotal, discount: less, tax, tax_rate: taxRate, total,
    items: counted.filter((item) => shows[item.kind] !== "hidden").map((item) => {
      const priced = shows[item.kind] === "prices";
      return {
        kind: item.kind, name: item.name, description: item.description, quantity: item.quantity, unit: item.unit, price_cents: priced ? item.price_cents : null,
        total_cents: priced ? lineTotal(item) : null,
        children: item.children.map((c) => ({ name: c.name, quantity: c.quantity, total_cents: !priced ? null : c.price_cents ? lineTotal(c) : 0 })),
      };
    }),
    ...(unseen ? { partial: true } : {}),
  };
}

/** Freezes the document and, when asked, opens a link to it. The token leaves this function once and is stored only as a hash. */
export async function freeze(q: Db, companyId: string, kind: "invoice" | "estimate", id: string, snapshot: Snapshot, withLink: boolean) {
  const token = withLink ? randomBytes(32).toString("base64url") : null;
  const hash = token && createHash("sha256").update(token).digest("hex");
  const expires = new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString();
  const { rows } = await sql<{ version: number }>`select freeze_document(${companyId}, ${kind}, ${id}, ${JSON.stringify(snapshot)}, ${hash}, ${expires}) as version`.execute(q);
  return { version: rows[0].version, link: token && `${env.appUrl}/d/${token}` };
}

const opened = z.object({
  version: z.number(),
  snapshot: snapshotSchema,
  logo: z.string().nullable(),
  payments: snapshotSchema.shape.payments.nullable(),
  options: z
    .array(z.object({ id: z.string(), status: z.enum(["draft", "sent", "approved", "declined"]), answered_name: z.string(), answered_at: z.string().nullable() }))
    .nullable(),
  today: z.string(),
});
export type Opened = z.output<typeof opened>;

/** A document by the link from a letter. No account: the token is the only right. */
export async function openDocument(token: string): Promise<Opened | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const { rows } = await asUser(null, (q) => sql<{ value: unknown }>`select open_document(${token}) as value`.execute(q));
  if (!rows[0]?.value) return null;
  const found = opened.parse(rows[0].value);
  return { ...found, snapshot: { ...found.snapshot, payments: found.payments ?? [] } };
}

export async function getLogo(q: Db, id: string | null) {
  if (!id) return null;
  const { rows } = await sql<{ png: string }>`select encode(png, 'base64') as png from company_logos where id = ${id}`.execute(q);
  return rows[0]?.png ?? null;
}

/** A frozen copy for the owner and the office, or null when there is no such version. */
export async function getRevision(kind: "invoice" | "estimate", id: string, version: number) {
  const { db, company } = await requireCompany(MANAGERS);
  return db(async (q) => {
    const row = await q
      .selectFrom("document_revisions")
      .select("snapshot")
      .where("company_id", "=", company.id)
      .where(kind === "invoice" ? "invoice_id" : "estimate_id", "=", id)
      .where("version", "=", version)
      .executeTakeFirst();
    if (!row) return null;
    const snapshot = snapshotSchema.parse(row.snapshot);
    return { snapshot, logo: await getLogo(q, snapshot.issuer.logo_id) };
  });
}

export function revisionsOf(q: Db, kind: "invoice" | "estimate", id: string) {
  return q
    .selectFrom("document_revisions")
    .select(["version", "created_at"])
    .where(kind === "invoice" ? "invoice_id" : "estimate_id", "=", id)
    .orderBy("version", "desc")
    .execute();
}
export async function openLinks(q: Db, kind: "invoice" | "estimate", id: string) {
  const { count } = await q
    .selectFrom("document_links")
    .select((e) => e.fn.countAll<number>().as("count"))
    .where(kind === "invoice" ? "invoice_id" : "estimate_id", "=", id)
    .where("revoked_at", "is", null)
    .where("expires_at", ">", new Date().toISOString())
    .executeTakeFirstOrThrow();
  return count;
}
