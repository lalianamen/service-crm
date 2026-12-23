import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { sql, type Insertable } from "kysely";
import { fitTotal, guessMethod, guessState, readDate, readMoney, readNumber, type ImportKind, type ImportRow } from "@/domain/import";
import type { DB } from "@/lib/database.types";
import type { Db } from "@/lib/db";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { reportSchema, type ImportProblem, type ImportReport } from "@/schemas/import";
import type { ItemKind } from "@/schemas/job";
import { requireCompany } from "./context";
import { addDays } from "./invoices";

type New<T extends keyof DB> = Insertable<DB[T]>;
type Context = { company: { id: string; timezone: string }; kind: ImportKind; states: Record<string, string> };

/** Something is wrong with one line of the file. The rest goes on. */
class RowError extends Error {
  constructor(readonly code: ImportProblem) {
    super(code);
  }
}

const clean = (text: string | undefined, max = 300) => (text ?? "").trim().slice(0, max);
const digits = (text: string) => text.replace(/\D/g, "").slice(-10);

/**
 * Brings the lines of one file in, inside the transaction of the caller. Everything known about the company is read once,
 * new records are collected in memory and written together, so a file of thousands of lines takes seconds.
 */
export async function importRows(q: Db, { company, kind, states }: Context, rows: ImportRow[]) {
  const report: ImportReport = { rows: rows.length, created: 0, skipped: 0, new_customers: 0, new_jobs: 0, file_cents: 0, made_cents: 0, paid_cents: 0, errors: [], warnings: [] };
  const now = new Date();
  const today = toLocalInput(now, company.timezone).slice(0, 10);

  const fresh = {
    customers: [] as New<"customers">[], contacts: [] as New<"customer_contacts">[], addresses: [] as New<"addresses">[],
    estimates: [] as New<"estimates">[], options: [] as New<"estimate_options">[],
    jobs: [] as New<"jobs">[], lines: [] as New<"line_items">[], costs: [] as New<"line_item_costs">[],
    invoices: [] as New<"invoices">[], payments: [] as New<"payments">[],
    records: [] as { entity: ImportKind; external_id: string; record_id: string }[],
  };

  // What is here already ---------------------------------------------------------------------------------
  const records = await q.selectFrom("import_records").select(["entity", "external_id", "record_id"]).where("company_id", "=", company.id).execute();
  const known = new Map(records.map((r) => [`${r.entity}:${r.external_id}`, r.record_id]));
  const remember = (entity: ImportKind, external: string, id: string) => {
    known.set(`${entity}:${external}`, id);
    fresh.records.push({ entity, external_id: external, record_id: id });
  };

  type Card = { id: string; name: string; streets: string[] };
  const cards = new Map<string, Card>();
  const byContact = new Map<string, Set<string>>();
  const byName = new Map<string, Card[]>();
  const link = (value: string, id: string) => value && byContact.set(value, (byContact.get(value) ?? new Set()).add(id));
  const addCard = (card: Card, values: string[]) => {
    cards.set(card.id, card);
    byName.set(card.name.toLowerCase(), [...(byName.get(card.name.toLowerCase()) ?? []), card]);
    values.forEach((v) => link(v, card.id));
  };
  const all = await q.selectFrom("customers").select(["id", "display_name"]).where("company_id", "=", company.id).where("deleted_at", "is", null).execute();
  const contacts = await q.selectFrom("customer_contacts").select(["customer_id", "type", "value"]).where("company_id", "=", company.id).where("deleted_at", "is", null).execute();
  const addresses = await q.selectFrom("addresses").select(["customer_id", "street"]).where("company_id", "=", company.id).where("deleted_at", "is", null).execute();
  const values = Map.groupBy(contacts, (c) => c.customer_id);
  const streets = Map.groupBy(addresses, (a) => a.customer_id);
  for (const c of all)
    addCard({ id: c.id, name: c.display_name, streets: (streets.get(c.id) ?? []).map((a) => a.street.toLowerCase()) },
      (values.get(c.id) ?? []).map((v) => (v.type === "phone" ? digits(v.value) : v.value.toLowerCase())));

  type Job = { id: string; number: number; total: number; customer: string; day: string };
  const jobsById = new Map<string, Job>();
  const jobsByNumber = new Map<number, Job>();
  const addJob = (job: Job) => {
    jobsById.set(job.id, job);
    jobsByNumber.set(job.number, job);
  };
  for (const j of await q.selectFrom("jobs").select(["id", "number", "total_cents", "customer_id", "completed_at", "created_at"]).where("company_id", "=", company.id).where("deleted_at", "is", null).execute())
    addJob({ id: j.id, number: j.number, total: j.total_cents, customer: j.customer_id, day: toLocalInput(j.completed_at ?? j.created_at, company.timezone).slice(0, 10) });
  // numbers of deleted documents stay taken too
  const taken = async (table: "jobs" | "invoices" | "estimates") => {
    const { rows: found } = await sql<{ number: number }>`select number from ${sql.table(table)} where ${sql.ref(table === "jobs" ? "company_id" : "issuer_id")} = ${company.id}`.execute(q);
    return new Set(found.map((r) => r.number));
  };
  const numbers = { job: await taken("jobs"), invoice: await taken("invoices"), estimate: await taken("estimates") };
  const wanted = new Set(rows.map((r) => readNumber(r.number)?.number ?? 0));
  const largest = (doc: keyof typeof numbers) => Math.max(0, ...numbers[doc], ...wanted);
  /** The number of the file when it is free, otherwise the next one after all others. */
  const giveNumber = (doc: keyof typeof numbers, asked: number | null) => {
    const number = asked && !numbers[doc].has(asked) ? asked : largest(doc) + 1;
    numbers[doc].add(number);
    return number;
  };

  const invoices = await q.selectFrom("invoices").select(["number", "job_id", "status"]).where("company_id", "=", company.id).execute();
  const invoiceJob = new Map(invoices.filter((i) => i.status !== "void").map((i) => [i.number, i.job_id]));
  const invoiced = new Set(invoiceJob.values());
  type Paid = { id: string; amount: number; kind: string };
  const paidOf = new Map<string, Paid[]>();
  const oldPayments = await q.selectFrom("payments").select(["id", "job_id", "amount_cents", "kind", "refund_of"]).where("company_id", "=", company.id).where("deleted_at", "is", null).execute();
  for (const p of oldPayments) paidOf.set(p.job_id, [...(paidOf.get(p.job_id) ?? []), { id: p.id, amount: p.amount_cents - oldPayments.filter((r) => r.refund_of === p.id).reduce((s, r) => s + r.amount_cents, 0), kind: p.kind }]);
  const paid = (job: string) => (paidOf.get(job) ?? []).reduce((sum, p) => sum + (p.kind === "refund" ? 0 : p.amount), 0);

  // Reading of cells -------------------------------------------------------------------------------------
  const money = (text: string | undefined) => {
    const cents = readMoney(text);
    if (cents === undefined || (cents !== null && Math.abs(cents) > 1_000_000_000)) throw new RowError("bad_money");
    return cents;
  };
  const day = (text: string | undefined) => {
    const date = readDate(text);
    if (date === undefined) throw new RowError("bad_date");
    return date;
  };
  /** A moment: with a zone as written, without one in the time of the company; a day alone means noon. */
  const moment = (text: string | undefined) => {
    const local = day(text);
    if (!local) return null;
    if (/T.*(Z|[+-]\d{2}:?\d{2})$/.test(text!.trim())) return new Date(text!.trim()).toISOString();
    return fromLocalInput(local.length === 10 ? `${local}T12:00` : local, company.timezone);
  };
  const localDay = (iso: string) => toLocalInput(iso, company.timezone).slice(0, 10);
  const place = (row: ImportRow) => {
    const own = { street: clean(row.street), unit: clean(row.unit, 50), city: clean(row.city, 100), state: clean(row.state, 50), zip: clean(row.zip, 20) };
    if (own.street || !clean(row.address)) return own;
    // "10 Main St, Los Angeles, CA 90001"; anything else stays whole in the street
    const parts = clean(row.address, 500).match(/^(.+?),\s*([^,\d]+),?\s+([A-Z]{2})\.?,?\s+(\d{5}(?:-\d{4})?)(?:,?\s*(?:US|USA|United States))?$/);
    return parts ? { ...own, street: parts[1].slice(0, 300), city: parts[2].trim(), state: parts[3], zip: parts[4] } : { ...own, street: clean(row.address) };
  };
  const stateOf = (type: "jobs" | "estimates" | "invoices", word: string | undefined) => {
    const w = clean(word);
    return w ? (states[w] ?? guessState(type, w)) : null;
  };

  // Making of records ------------------------------------------------------------------------------------
  const makeCustomer = (row: ImportRow, created: string | null) => {
    const id = randomUUID();
    const name = clean(row.name);
    const company_name = clean(row.company);
    let [first, last] = [clean(row.first_name), clean(row.last_name)];
    const type = /bus|comp|commerc|contractor/i.test(row.type ?? "") || (company_name && !first && !last && (!name || name === company_name)) ? ("business" as const) : ("homeowner" as const);
    if (!first && !last && name && name !== company_name && type === "homeowner") [first, last] = [name.split(/\s+/)[0], name.split(/\s+/).slice(1).join(" ")];
    const display = name || `${first} ${last}`.trim() || company_name || "Customer";
    fresh.customers.push({
      id, company_id: company.id, first_name: first, last_name: last, company_name: company_name || (type === "business" ? display : ""), display_name: display, type,
      source: clean(row.source, 100), payment_terms_days: /^\d{1,3}$/.test(clean(row.terms)) && Number(row.terms) <= 365 ? Number(row.terms) : null,
      ...(created && { created_at: created }),
    });
    const phones = [...new Set([row.phone, row.phone2, row.phone3].map((p) => clean(p, 50)).filter((p) => digits(p).length >= 7))];
    const emails = clean(row.email).split(/[;,\s]+/).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    phones.forEach((value, i) => fresh.contacts.push({ company_id: company.id, customer_id: id, type: "phone", label: "", value, is_primary: i === 0 }));
    emails.forEach((value, i) => fresh.contacts.push({ company_id: company.id, customer_id: id, type: "email", label: "", value, is_primary: i === 0 }));
    const at = place(row);
    if (at.street) fresh.addresses.push({ company_id: company.id, customer_id: id, ...at, note: "" });
    addCard({ id, name: display, streets: at.street ? [at.street.toLowerCase()] : [] }, [...phones.map(digits), ...emails.map((e) => e.toLowerCase())]);
    return id;
  };
  /** The customer of a document. "Customer" is a stand-in for many people, so that name alone never matches anybody. */
  const customerOf = (row: ImportRow) => {
    const external = clean(row.customer_id);
    const imported = external && known.get(`customers:${external}`);
    if (imported && cards.has(imported)) return imported;
    const found = new Set([digits(clean(row.phone)), clean(row.email).toLowerCase()].filter((v) => v.length >= 7).flatMap((v) => [...(byContact.get(v) ?? [])]));
    if (found.size === 1) return [...found][0];
    const name = (clean(row.name) || `${clean(row.first_name)} ${clean(row.last_name)}`.trim() || clean(row.company)).toLowerCase();
    const same = found.size ? [...found].map((id) => cards.get(id)!) : (byName.get(name) ?? []);
    const street = place(row).street.toLowerCase();
    const here = street ? same.filter((c) => c.streets.includes(street)) : [];
    if (here.length === 1) return here[0].id;
    if (same.length === 1 && name && name !== "customer") return same[0].id;
    report.new_customers++;
    const id = makeCustomer(row, null);
    remember("customers", external || `made:${id}`, id);
    return id;
  };
  const linesOf = (group: ImportRow[]) =>
    group.filter((r) => clean(r.item_name)).map((r) => {
      const kindWord = (r.item_kind ?? "").toLowerCase();
      const type: ItemKind = /equip/.test(kindWord) ? "equipment" : /material|part|product/.test(kindWord) ? "material" : "service";
      const quantity = Number((r.quantity ?? "").replace(/,/g, "")) || 1;
      return { kind: type, name: clean(r.item_name), description: clean(r.item_description, 5000), quantity: quantity > 0 ? Math.round(quantity * 1000) / 1000 : 1, unit: "", price_cents: money(r.price) ?? 0, cost_cents: money(r.cost) };
    });
  const fit = (group: ImportRow[], title: string) => {
    const [total, tax, discount] = [money(group[0].total), money(group[0].tax) ?? 0, Math.abs(money(group[0].discount) ?? 0)];
    if ((total ?? 0) < 0 || tax < 0) throw new RowError("bad_money");
    return fitTotal(linesOf(group), total, tax, discount, (name, cents) => ({ kind: "service" as ItemKind, name: name === "Work" && title ? title : name, description: "", quantity: 1, unit: "", price_cents: cents, cost_cents: null }));
  };
  const makeJob = (row: ImportRow, group: ImportRow[], asked: number | null, status: string, at: { created: string | null; scheduled: string | null; completed: string | null }) => {
    const title = clean(row.title);
    const { lines, totals, discount, rate } = fit(group, title);
    const id = randomUUID();
    const number = giveNumber("job", asked);
    const customer = customerOf(row);
    const completed = status === "completed" ? (at.completed ?? at.scheduled ?? at.created ?? now.toISOString()) : null;
    fresh.jobs.push({
      id, company_id: company.id, number, customer_id: customer, title: title || lines[0]?.name || "", work_mode: "field", ...place(row), note: clean(row.note, 5000), source: clean(row.source, 100),
      tags: [...new Set(clean(row.tags).split(/[,;]/).map((t) => t.trim()).filter(Boolean))], status: status as "completed", scheduled_start: at.scheduled, completed_at: completed,
      discount_type: "amount", discount_value: discount, tax_rate: rate, subtotal_cents: totals.subtotal, discount_cents: totals.discount, tax_cents: totals.tax, total_cents: totals.total,
      created_at: [at.created, completed, now.toISOString()].filter((x) => x !== null).toSorted()[0],
    });
    lines.forEach(({ cost_cents, ...line }, position) => {
      const line_id = randomUUID();
      fresh.lines.push({ id: line_id, company_id: company.id, job_id: id, position, ...line });
      if (cost_cents) fresh.costs.push({ line_item_id: line_id, company_id: company.id, job_id: id, cost_cents });
    });
    const job = { id, number, total: totals.total, customer, day: localDay(completed ?? at.scheduled ?? at.created ?? now.toISOString()) };
    addJob(job);
    return job;
  };
  const pay = (job: string, amount: number, date: string, external: string, extra: Partial<New<"payments">> = {}) => {
    const id = randomUUID();
    fresh.payments.push({ id, company_id: company.id, job_id: job, kind: "payment", method: "other", amount_cents: amount, paid_on: date > today ? today : date, check_number: "", note: "", refund_of: null, ...extra });
    paidOf.set(job, [...(paidOf.get(job) ?? []), { id, amount, kind: extra.kind ?? "payment" }]);
    report.paid_cents += extra.kind === "refund" ? -amount : amount;
    remember("payments", external, id);
  };

  // The lines of the file --------------------------------------------------------------------------------
  /** A line without an id gets one from its content; the second line exactly like it is a second record. */
  const seen = new Map<string, number>();
  const keyOf = (row: ImportRow) => {
    const hash = createHash("sha256").update(JSON.stringify(Object.entries(row).toSorted())).digest("hex").slice(0, 32);
    const nth = (seen.get(hash) ?? 0) + 1;
    seen.set(hash, nth);
    return `row:${hash}:${nth}`;
  };
  const warn = (row: number, code: ImportProblem) => report.warnings.push({ row, code });
  /** Lines of one document stand together: items of a job, options of an estimate. */
  const documents = Map.groupBy(rows.map((row, i) => ({ row, line: i + 2 })), ({ row, line }) => {
    if (kind === "jobs") return clean(row.number) || `line:${line}`;
    if (kind === "estimates") return String(readNumber(row.number)?.number ?? `line:${line}`);
    return `line:${line}`;
  });

  for (const group of documents.values()) {
    const { row, line } = group[0];
    const lines = group.map((g) => g.row);
    try {
      if (kind === "customers") {
        const external = clean(row.customer_id) || keyOf(row);
        if (known.has(`customers:${external}`)) {
          report.skipped++;
          continue;
        }
        if (![row.name, row.first_name, row.last_name, row.company].some((x) => clean(x)) && digits(clean(row.phone)).length < 7) throw new RowError("no_name");
        const contact = [row.phone, row.phone2, row.phone3].map((p) => digits(clean(p))).filter((p) => p.length >= 7);
        if ([...contact, clean(row.email).toLowerCase()].some((v) => v && byContact.has(v))) warn(line, "similar_customer");
        remember("customers", external, makeCustomer(row, moment(row.created)));
        report.created++;
      }

      if (kind === "jobs") {
        const number = readNumber(row.number);
        if (!number) throw new RowError("bad_number");
        const external = clean(row.number);
        if (known.has(`jobs:${external}`)) {
          report.skipped += group.length;
          continue;
        }
        if (numbers.job.has(number.number)) warn(line, "number_taken");
        const at = { created: moment(row.created), scheduled: moment(row.scheduled), completed: moment(row.completed) };
        let status = stateOf("jobs", row.status) ?? (at.completed ? "completed" : at.scheduled ? "scheduled" : "unscheduled");
        if (status === "scheduled" && !at.scheduled) status = "unscheduled";
        if (status === "completed" && !at.completed && !at.scheduled && !at.created) warn(line, "no_date");
        const paidNow = money(row.paid) ?? 0;
        const total = money(row.total);
        const job = makeJob(row, lines, number.number, status, at);
        remember("jobs", external, job.id);
        report.file_cents += total ?? job.total;
        report.made_cents += job.total;
        report.created++;
        if (paidNow > 0) pay(job.id, paidNow, job.day, `paid:job:${external}`);
      }

      if (kind === "estimates") {
        const number = readNumber(row.number);
        if (!number) throw new RowError("bad_number");
        const external = String(number.number);
        if (known.has(`estimates:${external}`)) {
          report.skipped += group.length;
          continue;
        }
        if (numbers.estimate.has(number.number)) warn(line, "number_taken");
        const created = moment(row.created) ?? now.toISOString();
        const id = randomUUID();
        const parts = [...Map.groupBy(lines, (r) => `${readNumber(r.number)?.part ?? ""}:${clean(r.option)}`).values()].map((part, position) => {
          const state = stateOf("estimates", part[0].status) ?? "open";
          const { lines: items, totals, discount, rate } = fit(part, clean(part[0].title));
          report.file_cents += money(part[0].total) ?? totals.total;
          report.made_cents += totals.total;
          const answer = state === "open" ? {} : { answered_at: created, answered_by: "user", answered_name: "Import" };
          return {
            state,
            option: {
              id: randomUUID(), company_id: company.id, estimate_id: id, position, name: clean(part[0].option, 200),
            status: state === "won" ? "approved" : state === "lost" ? "declined" : "draft", ...answer,
            items: JSON.stringify(items.map((i) => ({ ...i, supplier: "", price_item_id: null, children: [] }))),
            discount_type: "amount" as const, discount_value: discount, tax_rate: rate,
            subtotal_cents: totals.subtotal, discount_cents: totals.discount, tax_cents: totals.tax, total_cents: totals.total,
            },
          };
        });
        const outcome = parts.some((p) => p.state === "won") ? "won" : parts.every((p) => p.state === "lost") ? "lost" : "open";
        const firstItem = clean(row.title) || clean(row.item_name);
        fresh.estimates.push({
          id, company_id: company.id, issuer_id: company.id, number: giveNumber("estimate", number.number), customer_id: customerOf(row), title: firstItem, ...place(row),
          valid_until: day(row.valid_until)?.slice(0, 10) ?? addDays(localDay(created), 30), note: clean(row.note, 5000), outcome, created_at: created,
        });
        fresh.options.push(...parts.map((p) => p.option));
        remember("estimates", external, id);
        report.created++;
      }

      if (kind === "invoices") {
        const number = readNumber(row.number);
        if (!number) throw new RowError("bad_number");
        const external = clean(row.number);
        if (known.has(`invoices:${external}`)) {
          report.skipped++;
          continue;
        }
        if (numbers.invoice.has(number.number)) throw new RowError("number_taken");
        const status = stateOf("invoices", row.status) ?? "sent";
        const total = money(row.total);
        const asked = clean(row.job_number);
        const jobNumber = readNumber(asked);
        const foundId = asked && known.get(`jobs:${asked}`);
        let job = (foundId && jobsById.get(foundId)) || (jobNumber && jobsByNumber.get(jobNumber.number)) || null;
        const date = day(row.date)?.slice(0, 10) ?? job?.day;
        if (!date) throw new RowError("no_date");
        if (job && status !== "void" && invoiced.has(job.id)) throw new RowError("job_has_invoice");
        const [paidColumn, balance] = [money(row.paid), money(row.balance)];
        if (!job) {
          if (total === null) throw new RowError(asked ? "no_job" : "no_amount");
          // an invoice whose job is not in the files: the work is made from what the invoice says
          job = makeJob(row, [{ total: row.total }], null, "completed", { created: null, scheduled: null, completed: fromLocalInput(`${date}T12:00`, company.timezone) });
          remember("jobs", `invoice:${external}`, job.id);
          report.new_jobs++;
        } else if (total !== null && total !== job.total) warn(line, "total_differs");
        const due = day(row.due)?.slice(0, 10);
        const id = randomUUID();
        numbers.invoice.add(number.number);
        fresh.invoices.push({ id, company_id: company.id, issuer_id: company.id, number: number.number, job_id: job.id, status, invoice_date: date, due_date: due && due >= date ? due : addDays(date, due ? 0 : 14), message: clean(row.message, 5000) });
        remember("invoices", external, id);
        if (status !== "void") {
          invoiced.add(job.id);
          report.file_cents += total ?? job.total;
          report.made_cents += job.total;
          const all = paidColumn ?? (balance !== null ? (total ?? job.total) - balance : 0);
          const rest = all - paid(job.id);
          if (rest > 0) pay(job.id, rest, date, `paid:invoice:${external}`);
        }
        report.created++;
      }

      if (kind === "payments") {
        const external = clean(row.id) || keyOf(row);
        if (known.has(`payments:${external}`)) {
          report.skipped++;
          continue;
        }
        const amount = money(row.amount);
        if (!amount) throw new RowError("no_amount");
        const date = day(row.date)?.slice(0, 10);
        if (!date) throw new RowError("no_date");
        const [invoice, asked] = [clean(row.invoice_number), clean(row.job_number)];
        const byInvoice = invoice ? invoiceJob.get(readNumber(invoice)?.number ?? 0) : undefined;
        const jobId = byInvoice ?? (asked && (known.get(`jobs:${asked}`) ?? jobsByNumber.get(readNumber(asked)?.number ?? 0)?.id));
        if (!jobId || !jobsById.has(jobId)) throw new RowError("no_job");
        const card = jobsById.get(jobId)!;
        if (records.some((r) => r.entity === "payments" && r.external_id.startsWith("paid:") && paidOf.get(card.id)?.some((p) => p.id === r.record_id))) throw new RowError("already_paid");
        report.file_cents += amount;
        const refund = amount < 0 || /refund/i.test(row.method ?? "");
        const sum = Math.abs(amount);
        let refund_of: string | null = null;
        if (refund) {
          const source = (paidOf.get(jobId) ?? []).find((p) => p.kind !== "refund" && p.amount >= sum);
          if (!source) throw new RowError("refund_no_payment");
          source.amount -= sum;
          refund_of = source.id;
        }
        pay(jobId, sum, date, external, { kind: refund ? "refund" : "payment", refund_of, method: guessMethod(row.method), note: clean(row.note, 1000), check_number: clean(row.check_number, 30) });
        report.made_cents += refund ? -sum : sum;
        report.created++;
      }
    } catch (error) {
      if (!(error instanceof RowError)) throw error;
      report.errors.push({ row: line, code: error.code });
    }
  }

  // Writing ----------------------------------------------------------------------------------------------
  const put = async <T extends keyof DB>(table: T, list: New<T>[]) => {
    for (let i = 0; i < list.length; i += 500) await q.insertInto(table).values(list.slice(i, i + 500) as never).execute();
  };
  await put("customers", fresh.customers);
  await put("customer_contacts", fresh.contacts);
  await put("addresses", fresh.addresses);
  await put("estimates", fresh.estimates);
  await put("estimate_options", fresh.options);
  await put("jobs", fresh.jobs);
  await put("line_items", fresh.lines);
  await put("line_item_costs", fresh.costs);
  await put("invoices", fresh.invoices);
  await put("payments", fresh.payments.filter((p) => p.kind !== "refund"));
  await put("payments", fresh.payments.filter((p) => p.kind === "refund"));
  for (const [doc, list] of [["job", fresh.jobs], ["estimate", fresh.estimates], ["invoice", fresh.invoices]] as const)
    if (list.length) await sql`select raise_counter(${company.id}, ${doc}, ${Math.max(...list.map((x) => Number(x.number)))})`.execute(q);
  return { report, records: fresh.records };
}

/** What is in the company now, to compare with the other system. */
export async function getImports() {
  const { db, company } = await requireCompany(["owner"]);
  return db(async (q) => {
    const imports = await q.selectFrom("imports").select(["id", "kind", "file_name", "report", "created_at", "undone_at"]).where("company_id", "=", company.id).orderBy("created_at", "desc").limit(50).execute();
    const { rows } = await sql<{ customers: number; jobs: number; estimates: number; invoices: number; invoiced: number; paid: number; debt: number }>`
      select (select count(*) from customers where company_id = ${company.id} and deleted_at is null) as customers,
        (select count(*) from jobs where company_id = ${company.id} and deleted_at is null) as jobs,
        (select count(*) from estimates where company_id = ${company.id} and deleted_at is null) as estimates,
        count(*) filter (where m.invoice_id is not null) as invoices,
        coalesce(sum(m.total_cents) filter (where m.invoice_id is not null), 0)::bigint as invoiced,
        coalesce(sum(m.paid_cents - m.refunded_cents), 0)::bigint as paid,
        coalesce(sum(m.balance_cents) filter (where m.invoice_id is not null), 0)::bigint as debt
      from job_money m join jobs j on j.id = m.job_id where m.company_id = ${company.id} and j.deleted_at is null`.execute(q);
    return { totals: rows[0], imports: imports.map((i) => ({ ...i, report: reportSchema.parse(i.report) })) };
  });
}
