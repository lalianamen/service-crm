import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { join, newCompany, newUser, rows, run, saveCustomer, value } from "./helpers";

let owner: string, tech: string, stranger: string, company: string, second: string, foreign: string, customer: string;
beforeAll(async () => {
  [owner, stranger] = await Promise.all([newUser("Olga Test"), newUser("Stranger")]);
  [company, second] = [await newCompany(owner, "First Inc"), await newCompany(owner, "Second Inc")];
  foreign = await newCompany(stranger, "Foreign Inc");
  tech = await join(owner, company, "technician", "Tech");
  customer = (await saveCustomer(owner, company, { first_name: "Anna" })).data!;
}, 30_000);

const newJob = async (total = 100_00, assignees: string[] = []) => {
  const json = JSON.stringify({ customer_id: customer, work_mode: "field", discount_type: "amount", discount_value: 0, tax_rate: 0, subtotal_cents: total, discount_cents: 0, tax_cents: 0, total_cents: total, assignees, items: [] });
  const { data, error } = await value<string>(owner, sql`select save_job(${company}, null, ${randomUUID()}, ${json}) as value`);
  if (error) throw error;
  return data;
};
const newInvoice = async (job: string, issuer = company, due = "2099-01-01") => {
  const { data, error } = await rows<{ id: string; number: number }>(owner, sql`insert into invoices (company_id, issuer_id, job_id, invoice_date, due_date, number)
    values (${company}, ${issuer}, ${job}, '2020-01-01', ${due}, private.next_number(${company}, 'invoice')) returning id, number`);
  if (error) throw error;
  return data[0];
};
const pay = (user: string, job: string, amount: number, extra: { refund_of?: string; request?: string; on?: string } = {}) =>
  rows<{ id: string }>(user, sql`insert into payments (company_id, job_id, kind, method, amount_cents, paid_on, refund_of, request_id)
    values (${company}, ${job}, ${extra.refund_of ? "refund" : "payment"}, 'cash', ${amount}, ${extra.on ?? "2020-01-02"}, ${extra.refund_of ?? null}, ${extra.request ?? null}) returning id`);
const money = async (job: string) => (await rows<{ pay_status: string; balance_cents: number; overpaid_cents: number }>(owner, sql`select pay_status, balance_cents, overpaid_cents from job_money where job_id = ${job}`)).data![0];
const freeze = async (kind: string, id: string, total: number) => {
  const token = randomUUID().replaceAll("-", "").padEnd(43, "x");
  const hash = createHash("sha256").update(token).digest("hex");
  const { data: version, error } = await value<number>(owner, sql`select freeze_document(${company}, ${kind}, ${id}, ${JSON.stringify({ total, issuer: {} })}, ${hash}, now() + interval '1 day') as value`);
  if (error) throw error;
  await rows(owner, sql`select mark_sent(${company}, ${kind}, ${id}, ${version}, 'link', '')`);
  return { token, version };
};
const open = (token: string) => value<{ version: number; snapshot: { total: number } } | null>(null, sql`select open_document(${token}) as value`);

describe("money of a job", () => {
  it("goes through part payment, full payment, refund and overpayment", async () => {
    const job = await newJob();
    expect((await money(job)).pay_status).toBe("not_invoiced");
    await newInvoice(job);
    expect(await money(job)).toMatchObject({ pay_status: "unpaid", balance_cents: 100_00 });
    const first = (await pay(owner, job, 40_00)).data![0].id;
    expect(await money(job)).toMatchObject({ pay_status: "partial", balance_cents: 60_00 });
    await pay(owner, job, 60_00);
    expect(await money(job)).toMatchObject({ pay_status: "paid", balance_cents: 0 });
    expect((await pay(owner, job, 50_00, { refund_of: first })).error?.message).toBe("refund_too_big");
    expect((await pay(owner, job, 10_00, { refund_of: first })).error).toBeNull();
    expect((await pay(owner, job, 31_00, { refund_of: first })).error?.message).toBe("refund_too_big");
    expect(await money(job)).toMatchObject({ pay_status: "partial", balance_cents: 10_00 });
    expect((await rows(owner, sql`update payments set deleted_at = now() where id = ${first}`)).error?.message).toBe("has_refund");
    await pay(owner, job, 25_00);
    expect(await money(job)).toMatchObject({ pay_status: "paid", overpaid_cents: 15_00 });
  });

  it("two refunds at the same moment cannot give back more than was paid", async () => {
    const job = await newJob();
    const id = (await pay(owner, job, 100_00)).data![0].id;
    const both = await Promise.all([pay(owner, job, 70_00, { refund_of: id }), pay(owner, job, 70_00, { refund_of: id })]);
    expect(both.filter((r) => r.error === null)).toHaveLength(1);
  });

  it("the same request is one payment, and a payment cannot come from the future", async () => {
    const job = await newJob();
    const request = randomUUID();
    expect((await pay(owner, job, 1_00, { request })).error).toBeNull();
    expect((await pay(owner, job, 1_00, { request })).error?.code).toBe("23505");
    expect((await pay(owner, job, 1_00, { on: "2098-01-01" })).error?.message).toBe("bad_date");
  });

  it("an invoice past its date is overdue, one job has one invoice in force", async () => {
    const job = await newJob();
    const { id } = await newInvoice(job, company, "2020-02-01");
    expect((await money(job)).pay_status).toBe("overdue");
    await expect(newInvoice(job)).rejects.toThrow();
    await rows(owner, sql`update invoices set status = 'void' where id = ${id}`);
    expect((await money(job)).pay_status).toBe("not_invoiced");
    await newInvoice(job);
  });
});

describe("several companies over one base", () => {
  const add = (user: string, base = company, request = randomUUID()) => value<string>(user, sql`select add_issuer(${base}, 'Added Inc', ${request}) as value`);

  it("an invoice changes its company and keeps its number, the history says so", async () => {
    const request = randomUUID();
    const added = (await add(owner, company, request)).data!;
    expect((await add(owner, company, request)).data).toBe(added);
    const job = await newJob();
    const { id, number } = await newInvoice(job);
    await freeze("invoice", id, 100_00);
    const { data } = await rows<{ number: number }>(owner, sql`update invoices set issuer_id = ${added} where id = ${id} returning number`);
    expect(data![0].number).toBe(number);
    const { data: events } = await rows<{ issuer: unknown }>(owner, sql`select data -> 'changes' -> 'issuer' as issuer from activity_events where entity_id = ${job} and event_type = 'invoice_updated' and data -> 'changes' ? 'issuer'`);
    expect(events).toEqual([{ issuer: { from: "First Inc", to: "Added Inc" } }]);
    // one row of numbers, whatever company the next one comes from
    expect((await newInvoice(await newJob(), added)).number).toBe(number + 1);
  });

  it("only the owner adds one, the office may put it on documents, others may not", async () => {
    const office = await join(owner, company, "office", "Office");
    const added = (await add(owner)).data!;
    for (const user of [office, tech, stranger]) expect((await add(user)).error?.message).toBe("forbidden");
    // it is not a base itself
    expect((await add(owner, added)).error?.message).toBe("forbidden");
    const { id } = await newInvoice(await newJob());
    expect((await rows(office, sql`update invoices set issuer_id = ${added} where id = ${id} returning id`)).data).toHaveLength(1);
    expect((await rows(office, sql`update companies set name = 'X' where id = ${added} returning id`)).data).toHaveLength(0);
    expect((await rows(stranger, sql`select id from companies where id = ${added}`)).data).toHaveLength(0);
    expect((await rows(owner, sql`update companies set base_id = null where id = ${added}`)).error).not.toBeNull();
    const theirs = (await add(stranger, foreign)).data!;
    for (const issuer of [foreign, theirs])
      expect((await rows(owner, sql`update invoices set issuer_id = ${issuer} where id = ${id}`)).error?.message).toBe("forbidden");
    // another own company with a base of its own is allowed too
    expect((await rows(owner, sql`update invoices set issuer_id = ${second} where id = ${id} returning id`)).data).toHaveLength(1);
  });

  it("the thank-you text is ready at once, and stays empty when the owner clears it", async () => {
    const added = (await add(owner)).data!;
    const thanks = () => value<string>(owner, sql`select thank_you_text as value from companies where id = ${added}`);
    expect((await thanks()).data).toMatch(/^Thank you for your business!/);
    await rows(owner, sql`update companies set thank_you_text = '' where id = ${added}`);
    await rows(owner, sql`update companies set phone = '213-555-0100' where id = ${added}`);
    expect((await thanks()).data).toBe("");
  });
});

it("only known blocks can be switched off", async () => {
  const job = await newJob();
  expect((await rows(owner, sql`update jobs set blocks_off = '{warranty,equipment}' where id = ${job} returning id`)).data).toHaveLength(1);
  expect((await rows(owner, sql`update jobs set blocks_off = '{other}' where id = ${job}`)).error).not.toBeNull();
});

it("a technician and a stranger see no money, invoices, estimates or links", async () => {
  const job = await newJob(100_00, [tech]);
  const { id } = await newInvoice(job);
  const { id: payment } = (await pay(owner, job, 10_00)).data![0];
  await freeze("invoice", id, 1);
  for (const user of [tech, stranger, null]) {
    for (const table of ["invoices", "payments", "estimates", "estimate_options", "document_revisions", "document_links", "company_logos"]) {
      const { data } = await rows(user, sql`select * from ${sql.table(table)} where company_id = ${company}`);
      expect(data ?? [], `${table} for ${user}`).toEqual([]);
    }
    expect((await rows(user, sql`select * from list_invoices(${company}, '{}', 10, 0)`)).data ?? []).toEqual([]);
    if (user) {
      expect((await pay(user, job, 5_00)).error).not.toBeNull();
      expect((await rows(user, sql`update payments set amount_cents = 1 where id = ${payment} returning id`)).data ?? []).toEqual([]);
      expect((await rows(user, sql`select mark_sent(${company}, 'invoice', ${id}, 1, 'link', '')`)).error?.message).toBe("forbidden");
    }
  }
});

describe("documents by a link", () => {
  it("a sent copy never changes, a link shows the last one and stops when revoked, void or out of date", async () => {
    const { id } = await newInvoice(await newJob());
    const { token, version } = await freeze("invoice", id, 1);
    expect((await freeze("invoice", id, 1)).version).toBe(version);
    expect((await freeze("invoice", id, 2)).version).toBe(version + 1);
    expect((await open(token)).data).toMatchObject({ version: version + 1, snapshot: { total: 2 } });
    expect((await rows(owner, sql`update document_revisions set snapshot = '{}'`)).error).not.toBeNull();
    expect((await rows(owner, sql`delete from document_revisions`)).error).not.toBeNull();
    // the owner can close a link, but not prolong or open it again for another document
    expect((await rows(owner, sql`update document_links set expires_at = now() + interval '9 years'`)).error).not.toBeNull();
    expect((await open("z".repeat(43))).data).toBeNull();
    await rows(owner, sql`update invoices set status = 'void' where id = ${id}`);
    expect((await open(token)).data).toBeNull();
  });

  const newEstimate = async (until: string) => {
    const { data } = await rows<{ id: string }>(owner, sql`insert into estimates (company_id, issuer_id, number, customer_id, title, valid_until)
      values (${company}, ${company}, private.next_number(${company}, 'estimate'), ${customer}, 'Repair', ${until}) returning id`);
    const id = data![0].id;
    const { data: options } = await rows<{ id: string }>(owner, sql`insert into estimate_options (company_id, estimate_id, name, position, total_cents)
      values (${company}, ${id}, 'Good', 0, 100), (${company}, ${id}, 'Best', 1, 200) returning id`);
    return { id, options: options!.map((o) => o.id) };
  };
  const answer = (token: string, version: number, option: string | null, name = "Anna B") =>
    rows(null, sql`select answer_estimate(${token}, ${version}, ${option}, ${name})`);

  it("a customer approves one option once, only the version they see, only with a name", async () => {
    const { id, options } = await newEstimate("2099-01-01");
    const { token, version } = await freeze("estimate", id, 1);
    const other = await newEstimate("2099-01-01");
    expect((await answer(token, version, options[1], " ")).error?.message).toBe("name_required");
    expect((await answer(token, version + 1, options[1])).error?.message).toBe("estimate_changed");
    expect((await answer(token, version, other.options[0])).error).not.toBeNull();
    const twice = await Promise.all([answer(token, version, options[1]), answer(token, version, options[1])]);
    expect(twice.filter((r) => r.error === null)).toHaveLength(1);
    expect((await answer(token, version, null)).error?.message).toBe("already_answered");
    const { data } = await rows(owner, sql`select status, answered_name, answered_by from estimate_options where estimate_id = ${id} order by position`);
    expect(data).toEqual([{ status: "declined", answered_name: "Anna B", answered_by: "customer" }, { status: "approved", answered_name: "Anna B", answered_by: "customer" }]);
    expect((await rows(owner, sql`select outcome from estimates where id = ${id}`)).data).toEqual([{ outcome: "won" }]);
  });

  it("an estimate out of date, or being changed, cannot be approved", async () => {
    const old = await newEstimate("2020-01-01");
    const sent = await freeze("estimate", old.id, 1);
    expect((await answer(sent.token, sent.version, old.options[0])).error?.message).toBe("estimate_expired");
    const fresh = await newEstimate("2099-01-01");
    const now = await freeze("estimate", fresh.id, 1);
    await rows(owner, sql`update estimate_options set status = 'draft', total_cents = 999 where id = ${fresh.options[0]}`);
    expect((await answer(now.token, now.version, fresh.options[1])).error?.message).toBe("estimate_changed");
    await rows(owner, sql`update document_links set revoked_at = now() where estimate_id = ${fresh.id}`);
    expect((await answer(now.token, now.version, fresh.options[1])).error?.message).toBe("not_found");
  });
});

it("a logo has to be a small PNG and belongs to the owner's company", async () => {
  const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(100)]);
  const add = (user: string, to: string, data: Buffer) => run(user, (q) => q.insertInto("company_logos").values({ company_id: to, png: data }).returning("id").execute());
  expect((await add(owner, company, Buffer.from("<svg onload=alert(1)>".padEnd(100)))).error).not.toBeNull();
  expect((await add(owner, foreign, png)).error).not.toBeNull();
  const { data } = await add(owner, company, png);
  expect((await rows(owner, sql`update companies set logo_id = ${data![0].id} where id = ${second} returning id`)).error).not.toBeNull();
  expect((await rows(owner, sql`update companies set logo_id = ${data![0].id} where id = ${company} returning id`)).data).toHaveLength(1);
});
