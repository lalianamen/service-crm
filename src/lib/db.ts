import "server-only";
import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import pg from "pg";
import type { DB } from "./database.types";
import { env } from "./env";

// Values arrive the way database.types.ts describes them.
const types = new pg.TypeOverrides();
types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString());
types.setTypeParser(pg.types.builtins.DATE, (v) => v);
types.setTypeParser(pg.types.builtins.INT8, Number);
types.setTypeParser(pg.types.builtins.NUMERIC, Number);

/** Serverless copies of the site live side by side, so each keeps few connections and drops idle ones. */
export function newPool(connectionString: string, options: pg.PoolConfig = {}) {
  const pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000, ...options });
  // An idle connection closed by the server is normal: the next query opens a new one.
  pool.on("error", () => {});
  return pool;
}

let app: Kysely<DB> | undefined;
const getApp = () => (app ??= new Kysely<DB>({ dialect: new PostgresDialect({ pool: newPool(env.databaseUrl, { types }) }) }));

export type Db = Transaction<DB>;

/** Keeps the code and our own messages. The original text and "detail" may quote customer data. */
export class DbError extends Error {
  constructor(readonly code: string, message: string) {
    super(code === "P0001" ? message : `database error ${code}`);
    this.name = "DbError";
  }
}

/** Not a person at a screen: a program with a key, or the assistant on the phone. The history shows it by name. */
export type Program = { actor: "api" | "ai"; name: string; readOnly: boolean };

/**
 * The only way to the business tables. Everything in `work` runs in one transaction as this person,
 * so the access rules of the database decide what they see. null is someone who is not signed in.
 */
export async function asUser<T>(userId: string | null, work: (db: Db) => Promise<T>, program?: Program): Promise<T> {
  try {
    return await getApp()
      .transaction()
      .execute(async (db) => {
        // the database itself refuses to write for a key that may only read
        if (program?.readOnly) await sql`set transaction read only`.execute(db);
        await sql`select set_config('role', ${userId ? "authenticated" : "anon"}, true),
          set_config('app.user_id', ${userId ?? ""}, true),
          set_config('app.actor', ${program?.actor ?? ""}, true), set_config('app.actor_name', ${program?.name ?? ""}, true)`.execute(db);
        return work(db);
      });
  } catch (error) {
    if (error instanceof pg.DatabaseError) throw new DbError(error.code ?? "unknown", error.message);
    throw error;
  }
}
