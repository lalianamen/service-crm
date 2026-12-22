import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql, type RawBuilder } from "kysely";
import pg from "pg";
import type { MemberRole } from "@/lib/database.types";
import { asUser, DbError, type Db } from "@/lib/db";

// vitest.config.mts points both addresses at the local database.
export const authPool = new pg.Pool({ connectionString: process.env.AUTH_DATABASE_URL, max: 2 });

type Result<T> = { data: T; error: null } | { data: null; error: DbError };

/** Runs as this person through the same door as the site. A refusal of the database becomes a value. */
export async function run<T>(userId: string | null, work: (db: Db) => Promise<T>): Promise<Result<T>> {
  try {
    return { data: await asUser(userId, work), error: null };
  } catch (error) {
    if (error instanceof DbError) return { data: null, error };
    throw error;
  }
}

export const rows = <T = Record<string, unknown>>(userId: string | null, query: RawBuilder<unknown>) =>
  run(userId, async (db) => (await (query as RawBuilder<T>).execute(db)).rows);

export const value = async <T>(userId: string | null, query: RawBuilder<unknown>) => {
  const { data, error } = await rows<{ value: T }>(userId, query);
  return error ? { data: null, error } : { data: data[0].value, error: null };
};

export async function newUser(name: string) {
  const { rows } = await authPool.query<{ id: string }>("insert into auth.users (name, email) values ($1, $2) returning id", [
    name,
    `${randomUUID()}@example.com`,
  ]);
  return rows[0].id;
}

export async function newCompany(owner: string, name: string, requestId: string = randomUUID()) {
  const { data, error } = await value<string>(owner, sql`select create_company(${name}, 'hvac', ${requestId}) as value`);
  if (error) throw error;
  return data;
}

export async function invite(owner: string, company: string, role: MemberRole, expiresInMs = 60_000) {
  const token = randomBytes(32).toString("base64url");
  const { error } = await run(owner, (db) =>
    db
      .insertInto("invitations")
      .values({
        company_id: company,
        role,
        token_hash: createHash("sha256").update(token).digest("hex"),
        expires_at: new Date(Date.now() + expiresInMs).toISOString(),
        created_by: owner,
      })
      .execute(),
  );
  return { token, error };
}

export const accept = (user: string, token: string) => value<string>(user, sql`select accept_invitation(${token}) as value`);

export async function join(owner: string, company: string, role: MemberRole, name: string) {
  const user = await newUser(name);
  const { token, error } = await invite(owner, company, role);
  if (error) throw error;
  const accepted = await accept(user, token);
  if (accepted.error) throw accepted.error;
  return user;
}

export const saveCustomer = (user: string, company: string, data: object, id: string | null = null, requestId: string = randomUUID()) =>
  value<string>(user, sql`select save_customer(${company}, ${id}, ${requestId}, ${JSON.stringify(data)}) as value`);

export const duplicates = (user: string, company: string, data: object, exclude: string | null = null) =>
  rows(user, sql`select * from find_customer_duplicates(${company}, ${exclude}, ${JSON.stringify(data)})`);

export const list = (user: string | null, company: string, query = "", filter = "all") =>
  rows<{ display_name: string; needs_details: boolean }>(
    user,
    sql`select * from list_customers(${company}, p_query => ${query}, p_filter => ${filter})`,
  );

export const phone = (value: string, is_primary = true) => ({ type: "phone", value, is_primary });
