import { getStore } from "@netlify/blobs";
import type { Config } from "@netlify/functions";
import pg from "pg";
import { outdated, seal, unseal } from "../../scripts/backup-format.mjs";

/** Once a night: reads the whole database with a login that can do nothing else, encrypts it and stores it here, apart from the database. */
export default async function backup() {
  const { BACKUP_DATABASE_URL: url, BACKUP_KEY: key } = process.env;
  if (!url || !key) return console.log("backup is off");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("begin isolation level repeatable read read only");
    const { rows } = await client.query<{ name: string; line: unknown }>("select name, line from backup.dump()");
    await client.query("commit");
    const file = seal(rows, key);
    // a copy that cannot be opened is not a copy
    if (unseal(file, key).length !== rows.length) throw new Error("the copy does not open");
    const store = getStore("backups");
    const today = new Date().toISOString().slice(0, 10);
    await store.set(today, new Uint8Array(file).buffer, { metadata: { rows: rows.length, bytes: file.length } });
    const { blobs } = await store.list();
    for (const name of outdated(blobs.map((b) => b.key), today)) await store.delete(name);
    console.log("backup done", rows.length, "rows,", file.length, "bytes");
  } finally {
    await client.end();
  }
}

// 3:20 at night in Los Angeles in winter
export const config: Config = { schedule: "20 11 * * *" };
