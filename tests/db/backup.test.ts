import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as path } from "node:path";
import { sql } from "kysely";
import pg from "pg";
import { expect, it } from "vitest";
import { outdated, seal, unseal } from "../../scripts/backup-format.mjs";
import { newCompany, newUser, phone, saveCustomer, rows } from "./helpers";

const HOST = "127.0.0.1:54329";
const query = async <T extends pg.QueryResultRow>(url: string, text: string) => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query<T>(text)).rows;
  } finally {
    await client.end();
  }
};
const DUMP = "select name, line from backup.dump()";

it("the nightly login reads everything only through the copy, others cannot use it", async () => {
  const backup = `postgres://crm_backup:local@${HOST}/crm`;
  for (const text of ["select * from public.customers", "select * from auth.users", "delete from public.customers", "create table public.x ()"]) await expect(query(backup, text)).rejects.toThrow();
  await expect(query(`postgres://crm_app:local@${HOST}/crm`, DUMP)).rejects.toThrow();
  await expect(query(`postgres://crm_auth:local@${HOST}/crm`, DUMP)).rejects.toThrow();
  const owner = await newUser("X");
  expect((await rows(owner, sql.raw(DUMP))).error).not.toBeNull();
});

it("a copy opens in a new database with every row the same, and never over an existing one", async () => {
  const owner = await newUser("Backup Owner");
  const company = await newCompany(owner, "Copy Inc");
  const { data: customer } = await saveCustomer(owner, company, { first_name: "Анна \"Q\"", contacts: [phone("323-555-0199")] });
  const items = JSON.stringify({ customer_id: customer, work_mode: "field", discount_type: "amount", discount_value: 0, tax_rate: 9.75, subtotal_cents: 100, discount_cents: 0, tax_cents: 0, total_cents: 100, assignees: [], items: [{ kind: "service", name: "Work", description: "", quantity: 1.5, unit: "", price_cents: 100, taxable: false, children: [] }] });
  await rows(owner, sql`select save_job(${company}, null, ${randomUUID()}, ${items})`);
  await rows(owner, sql`insert into company_logos (company_id, png) values (${company}, ${Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(100, 7)])})`);

  const key = randomBytes(32).toString("base64");
  const name = `restore_${randomUUID().slice(0, 8)}`;
  const admin = `postgres://postgres:local@${HOST}`;
  const dump = await query<{ name: string; line: object }>(`postgres://crm_backup:local@${HOST}/crm`, DUMP);
  const file = seal(dump, key);
  expect(file.includes("Copy Inc")).toBe(false);
  expect(() => unseal(file, randomBytes(32).toString("base64"))).toThrow();
  const at = path(mkdtempSync(path(tmpdir(), "copy-")), "copy.enc");
  writeFileSync(at, file);
  await query(`${admin}/postgres`, `create database ${name}`);
  try {
    const env = { ...process.env, DATABASE_ADMIN_URL: `${admin}/${name}`, BACKUP_KEY: key, NODE_OPTIONS: "" };
    execFileSync("node", ["scripts/db.mjs", "migrate"], { env });
    execFileSync("node", ["scripts/restore.mjs", at], { env });
    const again = await query<{ name: string; line: object }>(`${admin}/${name}`, DUMP);
    const plain = (all: { name: string; line: object }[]) => all.filter((r) => r.name !== "migrations.applied").map((r) => JSON.stringify(r)).toSorted();
    expect(plain(again)).toEqual(plain(dump));
    // links and triggers are back
    const [{ links }] = await query<{ links: string }>(`${admin}/${name}`, "select count(*) as links from pg_constraint where contype = 'f'");
    expect([{ links }]).toEqual(await query(`${admin}/crm`, "select count(*) as links from pg_constraint where contype = 'f'"));
    expect(await query(`${admin}/${name}`, "select 1 from pg_trigger where not tgisinternal and tgenabled = 'D'")).toEqual([]);
    expect(() => execFileSync("node", ["scripts/restore.mjs", at], { env, stdio: "pipe" })).toThrow();
  } finally {
    await query(`${admin}/postgres`, `drop database ${name} with (force)`);
  }
}, 60_000);

it("keeps 30 days and one copy of each month", () => {
  const days = Array.from({ length: 500 }, (_, i) => new Date(Date.UTC(2026, 11, 23) - i * 86_400_000).toISOString().slice(0, 10));
  const gone = new Set(outdated(days, "2026-12-23"));
  const kept = days.filter((d) => !gone.has(d));
  expect(kept.slice(0, 31)).toEqual(days.slice(0, 31));
  expect(kept.slice(31)).toEqual(["2026-11-01", "2026-10-01", "2026-09-01", "2026-08-01", "2026-07-01", "2026-06-01", "2026-05-01", "2026-04-01", "2026-03-01", "2026-02-01", "2026-01-01"]);
});
