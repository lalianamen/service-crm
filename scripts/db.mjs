// Applies db/migrations in order. "reset" first erases everything and works only on a local database.
//   node scripts/db.mjs migrate | reset
// For a hosted database set DATABASE_ADMIN_URL, APP_DB_PASSWORD and AUTH_DB_PASSWORD.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const LOCAL = "postgres://postgres:local@127.0.0.1:54329/crm";
const url = process.env.DATABASE_ADMIN_URL ?? LOCAL;
const isLocal = ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
const command = process.argv[2];
if (!["migrate", "reset"].includes(command)) throw new Error("Use: migrate or reset");
if (command === "reset" && !isLocal) throw new Error("reset works only on a local database");

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  if (command === "reset")
    await client.query("drop schema if exists public, private, auth, extensions, backup, migrations cascade; create schema public");
  await client.query(
    "create schema if not exists migrations; create table if not exists migrations.applied (name text primary key, at timestamptz not null default now())",
  );
  const done = new Set((await client.query("select name from migrations.applied")).rows.map((r) => r.name));
  const folder = new URL("../db/migrations/", import.meta.url);
  for (const name of (await readdir(folder)).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    await client.query("begin");
    try {
      await client.query(await readFile(new URL(name, folder), "utf8"));
      await client.query("insert into migrations.applied (name) values ($1)", [name]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
    console.log("applied", name);
  }
  for (const [role, password] of [
    ["crm_app", process.env.APP_DB_PASSWORD ?? (isLocal && "local")],
    ["crm_auth", process.env.AUTH_DB_PASSWORD ?? (isLocal && "local")],
    ["crm_backup", process.env.BACKUP_DB_PASSWORD ?? (isLocal && "local")],
  ])
    if (password) await client.query(`alter role ${role} password ${client.escapeLiteral(password)}`);
} finally {
  await client.end();
}
