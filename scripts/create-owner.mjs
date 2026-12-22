// Makes the account and the first company of an owner, and prints a temporary password.
// At the first sign-in the CRM asks for an own password and shows nothing before that.
//   OWNER_EMAIL=... OWNER_NAME=... COMPANY_NAME=... node scripts/create-owner.mjs
// The email must really belong to the owner: a Google account with this email opens the CRM too.
// For a hosted database set DATABASE_ADMIN_URL.
import { randomInt } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const HOURS = 48;
const { OWNER_EMAIL, OWNER_NAME, COMPANY_NAME } = process.env;
if (!OWNER_EMAIL || !OWNER_NAME || !COMPANY_NAME) throw new Error("Set OWNER_EMAIL, OWNER_NAME and COMPANY_NAME");

// no letters and digits that look alike: the password is typed by hand on a phone
const letters = "abcdefghjkmnpqrstuvwxyz23456789";
const password = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join("")).join("-");

const client = new pg.Client({ connectionString: process.env.DATABASE_ADMIN_URL ?? "postgres://postgres:local@127.0.0.1:54329/crm" });
await client.connect();
try {
  await client.query("begin");
  const { rows } = await client.query(
    `insert into auth.users (name, email, "emailVerified", "temporaryPasswordUntil")
     values ($1, lower($2), true, now() + make_interval(hours => $3)) returning id`,
    [OWNER_NAME, OWNER_EMAIL, HOURS],
  );
  const { id } = rows[0];
  await client.query(`insert into auth.account ("accountId", "providerId", "userId", password) values ($1::text, 'credential', $1::uuid, $2)`, [
    id,
    await hashPassword(password),
  ]);
  await client.query("select set_config('app.user_id', $1, true)", [id]);
  await client.query("select public.create_company($1, 'hvac', gen_random_uuid())", [COMPANY_NAME]);
  await client.query("commit");
  console.log(password);
} catch (error) {
  await client.query("rollback");
  // the original text may quote the email
  throw new Error(error.code === "23505" ? "This email already has an account" : `database error ${error.code ?? error.message}`);
} finally {
  await client.end();
}
