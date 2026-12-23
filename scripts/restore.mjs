// Puts a nightly copy into a NEW EMPTY database. See docs/restore.md.
//   BACKUP_KEY=… DATABASE_ADMIN_URL=… node scripts/restore.mjs 2026-12-23.enc
// First run scripts/db.mjs migrate against the same address, with the code of the time of the copy or newer.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { unseal } from "./backup-format.mjs";

const { BACKUP_KEY, DATABASE_ADMIN_URL } = process.env;
const rows = unseal(await readFile(process.argv[2]), BACKUP_KEY);
const tables = Map.groupBy(rows, ([name]) => name);
const client = new pg.Client({ connectionString: DATABASE_ADMIN_URL });
await client.connect();
const quote = (name) => name.split(".").map((part) => client.escapeIdentifier(part)).join(".");
try {
  await client.query("begin");
  if ((await client.query("select 1 from auth.users limit 1")).rowCount) throw new Error("This database is not empty. A copy goes only into a new one.");
  // rows come in any order and as they were: without links between tables and without triggers
  const { rows: links } = await client.query(`select conrelid::regclass::text as "table", conname, pg_get_constraintdef(oid) as def from pg_constraint
    where contype = 'f' and connamespace in (select oid from pg_namespace where nspname in ('public', 'auth')) and conparentid = 0`);
  for (const l of links) await client.query(`alter table ${l.table} drop constraint ${client.escapeIdentifier(l.conname)}`);
  for (const [name, lines] of tables) {
    if (name === "migrations.applied") continue;
    const table = quote(name);
    const { rows: columns } = await client.query("select column_name as c, is_identity = 'YES' as identity from information_schema.columns where table_schema || '.' || table_name = $1 and is_generated = 'NEVER'", [name]);
    const known = columns.map((x) => x.c).filter((c) => c in lines[0][1]);
    const list = known.map((c) => client.escapeIdentifier(c)).join(", ");
    await client.query(`alter table ${table} disable trigger user`);
    for (let i = 0; i < lines.length; i += 1000)
      await client.query(`insert into ${table} (${list}) overriding system value select ${list} from jsonb_populate_recordset(null::${table}, $1::jsonb)`, [JSON.stringify(lines.slice(i, i + 1000).map(([, row]) => row))]);
    await client.query(`alter table ${table} enable trigger user`);
    for (const { c, identity } of columns)
      if (identity) await client.query(`select setval(pg_get_serial_sequence($1, $2), (select coalesce(max(${client.escapeIdentifier(c)}), 1) from ${table}))`, [table, c]);
  }
  for (const l of links) await client.query(`alter table ${l.table} add constraint ${client.escapeIdentifier(l.conname)} ${l.def}`);
  await client.query("commit");
  console.log("restored", rows.length, "rows in", tables.size, "tables");
} catch (error) {
  await client.query("rollback");
  throw error;
} finally {
  await client.end();
}
