import "server-only";
import { after } from "next/server";
import { z } from "zod";
import { fromLocalInput } from "@/lib/time";
import { centsToInput } from "@/domain/money";
import { customerListSchema } from "@/schemas/customer";
import { estimateTabs, invoiceTabs } from "@/schemas/document";
import { active, readShows } from "@/domain/blocks";
import { emptyOption, itemKinds, jobTabs, type JobInput } from "@/schemas/job";
import { leadSchema, leadTabs } from "@/schemas/lead";
import { requireCompany } from "./context";
import { saveCustomer } from "./customer-actions";
import { getCustomer, listCustomers } from "./customers";
import { findEstimates } from "./estimates";
import { findInvoices, todayIn } from "./invoices";
import { saveJob, setJobStatus } from "./job-actions";
import { getJob, listJobs } from "./jobs";
import { createLead } from "./lead-actions";
import { mailLead } from "./lead-mail";
import { listLeads } from "./leads";
import { listPriceItems } from "./price";
import type { ErrorCode } from "./result";
import { getVisits } from "./schedule";

/** A refusal with a reason another program can read. */
export class Refusal extends Error {
  constructor(readonly code: ErrorCode | "duplicates", readonly details?: unknown) {
    super(code);
  }
}

type Operation<S extends z.ZodObject = z.ZodObject> = {
  /** The name of the tool for an assistant. */
  name: string;
  method: "GET" | "POST";
  /** After /api/v1/ */
  path: string;
  about: string;
  input: S;
  /** The request id makes a repeated POST return the same record. */
  run: (input: z.output<S>, requestId: string) => Promise<unknown>;
};
const operation = <S extends z.ZodObject>(o: Operation<S>) => o as unknown as Operation;

const q = z.string().max(200).default("").describe("Words to look for: a name, a phone, an address, a number");
const page = z.coerce.number().int().min(1).max(100_000).default(1).describe("25 records on a page");
const day = z.union([z.literal(""), z.iso.date()]).default("");
const id = z.uuid();
const text = (max: number) => z.string().trim().max(max).default("");
const list = <T>({ rows, total }: { rows: T[]; total: number }, show: (row: T) => object) => ({ total, records: rows.map(show) });
const pick = <T extends object, K extends keyof T>(row: T, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, row[k]])) as Pick<T, K>;

/**
 * Everything another program can do. Both doors, /api/v1 and /api/mcp, are made from this list.
 * Purchase prices, suppliers and profit never leave through it.
 */
export const operations: Operation[] = [
  operation({
    name: "find_customers", method: "GET", path: "customers", about: "Customers, newest first",
    input: z.object({ q, page }),
    run: async (input) => list(await listCustomers(customerListSchema.parse(input)), (c) => ({
      ...pick(c, "id", "display_name", "type", "phone", "email", "address", "do_not_service", "created_at"), debt_cents: c.debt,
    })),
  }),
  operation({
    name: "get_customer", method: "GET", path: "customers/{id}", about: "One customer with contacts and addresses",
    input: z.object({ id }),
    run: async ({ id }) => {
      const c = await getCustomer(id);
      return {
        ...pick(c, "id", "display_name", "first_name", "last_name", "company_name", "type", "source", "do_not_service", "created_at"),
        contacts: c.customer_contacts.map((x) => pick(x, "type", "value", "label", "is_primary")),
        addresses: c.addresses.map((x) => pick(x, "street", "unit", "city", "state", "zip", "note", "is_office")),
      };
    },
  }),
  operation({
    name: "create_customer", method: "POST", path: "customers", about: "New customer. Somebody with the same phone, email or address is returned as a duplicate instead",
    input: z.object({
      type: z.enum(["homeowner", "business"]).default("homeowner"), first_name: text(100), last_name: text(100), company_name: text(200), phone: text(50), email: text(320),
      street: text(300), unit: text(50), city: text(100), state: text(50), zip: text(20), source: text(100),
      allow_duplicate: z.boolean().default(false).describe("Create even if somebody looks the same"),
    }),
    run: async ({ phone, email, street, unit, city, state, zip, allow_duplicate, ...person }, requestId) => {
      const contact = (type: "phone" | "email", value: string) => ({ id: null, type, label: "", value, is_primary: true });
      const result = await saveCustomer({
        id: null, requestId, ignoreDuplicates: allow_duplicate,
        data: {
          ...person, display_name: "", payment_terms_days: "", do_not_service: false, sms_consent: false, email_consent: false, bills_to_customer_id: null,
          contacts: [...(phone ? [contact("phone", phone)] : []), ...(email ? [contact("email", email)] : [])],
          addresses: street ? [{ id: null, street, unit, city, state, zip, note: "", is_office: person.type === "business" }] : [],
        },
      });
      if (result.status === "duplicates") throw new Refusal("duplicates", result.duplicates.map((d) => ({ id: d.id, name: d.display_name, same: d.reason })));
      if (result.status === "error") throw new Refusal(result.error);
      return { id: result.id };
    },
  }),
  operation({
    name: "list_leads", method: "GET", path: "leads", about: "Requests from people who asked for service",
    input: z.object({ q, page, tab: z.enum(leadTabs).default("open") }),
    run: async (input) => list(await listLeads(input), (l) => pick(l, "id", "status", "name", "phone", "email", "address", "note", "source", "customer_id", "job_id", "estimate_id", "created_at")),
  }),
  operation({
    name: "create_lead", method: "POST", path: "leads", about: "New request: a name, a phone or an email, and what is needed. A website form or a call goes here",
    input: z.object({ name: text(200), phone: text(50), email: text(320), address: text(500), note: text(10_000).describe("What is needed, in the words of the person"), source: text(100).describe("Where it came from: Website, Yelp") }),
    run: async (input, requestId) => {
      if (!leadSchema.safeParse(input).success) throw new Refusal("invalid");
      const result = await createLead(input, requestId);
      if ("error" in result) throw new Refusal(result.error);
      const { db, company } = await requireCompany();
      const { email } = await db((x) => x.selectFrom("companies").select("email").where("id", "=", company.id).executeTakeFirstOrThrow());
      if (result.fresh) after(() => mailLead(email, result.id, input));
      return { id: result.id };
    },
  }),
  operation({
    name: "list_jobs", method: "GET", path: "jobs", about: "Jobs. from and to are days of the visit or of the completion",
    input: z.object({ q, page, tab: z.enum(jobTabs).default("all"), from: day, to: day }),
    run: async (input) => list(await listJobs(input), (j) => pick(j, "id", "number", "title", "status", "customer_id", "customer", "address", "scheduled_start", "completed_at", "assignees", "total_cents", "balance_cents", "pay_status", "created_at")),
  }),
  operation({
    name: "get_job", method: "GET", path: "jobs/{id}", about: "One job with its line items",
    input: z.object({ id }),
    run: async ({ id }) => {
      const j = await getJob(id);
      return {
        ...pick(j, "id", "number", "title", "status", "work_mode", "street", "unit", "city", "state", "zip", "note", "summary", "scheduled_start", "scheduled_end", "completed_at", "created_at"),
        customer: { id: j.customer_id, ...j.customer }, assignees: j.assignees.map((a) => a.name),
        items: active(j.items, j.blocks_off).map((i) => ({ ...pick(i, "kind", "name", "description", "quantity", "unit", "price_cents"), parts: i.children.map((c) => pick(c, "name", "quantity", "price_cents")) })),
        subtotal_cents: j.totals.subtotal, discount_cents: j.totals.discount, tax_cents: j.totals.tax, total_cents: j.totals.total,
      };
    },
  }),
  operation({
    name: "create_job", method: "POST", path: "jobs", about: "New job for a customer who is in the CRM already",
    input: z.object({
      customer_id: id, title: text(300), note: text(10_000).describe("For the staff, the customer does not see it"),
      street: text(300), unit: text(50), city: text(100), state: text(50), zip: text(20),
      scheduled: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)]).default("").describe("Local time of the company, like 2026-12-24T09:00. Empty: no time yet"),
      minutes: z.number().int().min(5).max(1440).optional(),
      items: z.array(z.object({ kind: z.enum(itemKinds), name: z.string().trim().min(1).max(300), description: text(5000), quantity: z.number().positive().max(1_000_000).default(1), price_cents: z.number().int().min(0).max(1_000_000_000).optional() })).max(200).default([]),
    }),
    run: async ({ customer_id, title, note, scheduled, minutes, items, ...place }, requestId) => {
      const { company } = await requireCompany();
      const data: JobInput = {
        customer_id, new_customer: null, title, note, work_mode: company.work_mode, place: { ...place, note: "" }, scheduled, minutes: minutes ? String(minutes) : "", completed: "", paid: "",
        source: "", job_type: "", tags: "", asset_id: null, new_asset: null, callback_of: null, assignees: [], estimate: null, show: readShows({}),
        options: [{ ...emptyOption(0), off: [], items: items.map(({ quantity, price_cents, ...item }) => ({
          ...item, id: null, quantity: String(quantity), unit: "", price: price_cents === undefined ? "" : centsToInput(price_cents), cost: "", taxable: false, supplier: "", price_item_id: null, save_to_price: false, children: [],
        })) }],
      };
      const result = await saveJob({ id: null, requestId, updatedAt: null, ignoreDuplicates: false, data });
      if (result.status !== "saved") throw new Refusal(result.status === "error" ? result.error : "duplicates");
      return { id: result.id };
    },
  }),
  operation({
    name: "set_job_status", method: "POST", path: "jobs/{id}/status", about: "Moves a job: the person is on the way, works, has finished",
    input: z.object({ id, status: z.enum(["on_my_way", "in_progress", "completed"]) }),
    run: async ({ id, status }) => {
      await getJob(id); // of this company
      const form = new FormData();
      form.set("id", id);
      form.set("step", status);
      const { error } = await setJobStatus({}, form);
      if (error) throw new Refusal(error);
      return { id, status };
    },
  }),
  operation({
    name: "get_schedule", method: "GET", path: "schedule", about: "Visits from one day to another, both included. Without days: today",
    input: z.object({ from: day, to: day }),
    run: async ({ from, to }) => {
      const { company } = await requireCompany();
      const first = from || todayIn(company.timezone);
      const visits = await getVisits(first, to || first);
      return { total: visits.length, records: visits.map(({ start, names, planned, ...v }) => ({ ...pick(v, "id", "number", "title", "status", "customer", "address", "minutes"), start: fromLocalInput(start, company.timezone), start_local: start, planned, assignees: names })) };
    },
  }),
  operation({
    name: "list_estimates", method: "GET", path: "estimates", about: "Estimates with the lowest and the highest option",
    input: z.object({ q, page, tab: z.enum(estimateTabs).default("all"), from: day, to: day }),
    run: async (input) => list(await findEstimates(input), (e) => pick(e, "id", "number", "title", "outcome", "sent", "customer_id", "customer", "address", "options", "low_cents", "high_cents", "valid_until", "job_id", "created_at")),
  }),
  operation({
    name: "list_invoices", method: "GET", path: "invoices", about: "Invoices with what is paid and what is owed",
    input: z.object({ q, page, tab: z.enum(invoiceTabs).default("all"), from: day, to: day }),
    run: async (input) => list(await findInvoices(input), (i) => pick(i, "id", "number", "issuer", "status", "pay_status", "invoice_date", "due_date", "job_id", "title", "customer_id", "customer", "total_cents", "paid_cents", "balance_cents")),
  }),
  operation({
    name: "search_price_list", method: "GET", path: "price-items", about: "Selling prices from the price list",
    input: z.object({ kind: z.enum(itemKinds).default("service"), q, page }),
    run: async (input) => list(await listPriceItems({ ...input, filter: "all" }), (i) => pick(i, "id", "name", "code", "unit", "category", "price_cents")),
  }),
];
