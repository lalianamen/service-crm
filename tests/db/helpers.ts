import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database, Enums } from "@/lib/database.types";

const url = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
// The fixed key every local Supabase uses. Tests never run against a hosted project.
const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error("Database tests run only against a local Supabase");

export const anon = () => createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

export async function newUser(name: string) {
  const client = anon();
  const { data, error } = await client.auth.signUp({
    email: `${randomUUID()}@example.com`,
    password: randomUUID(),
    options: { data: { full_name: name } },
  });
  if (error) throw error;
  return { client, id: data.user!.id };
}
export type TestUser = Awaited<ReturnType<typeof newUser>>;

export async function newCompany(owner: TestUser, name: string, requestId = randomUUID()) {
  const { data, error } = await owner.client.rpc("create_company", { p_name: name, p_industry: "hvac", p_request_id: requestId });
  if (error) throw error;
  return data;
}

export async function invite(owner: TestUser, company: string, role: Enums<"member_role">, expiresInMs = 60_000) {
  const token = randomBytes(32).toString("base64url");
  const { error } = await owner.client.from("invitations").insert({
    company_id: company,
    role,
    token_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: new Date(Date.now() + expiresInMs).toISOString(),
    created_by: owner.id,
  });
  return { token, error };
}

export async function join(owner: TestUser, company: string, role: Enums<"member_role">, name: string) {
  const user = await newUser(name);
  const { token, error } = await invite(owner, company, role);
  if (error) throw error;
  const accepted = await user.client.rpc("accept_invitation", { p_token: token });
  if (accepted.error) throw accepted.error;
  return user;
}

export function saveCustomer(user: TestUser, company: string, data: object, id: string | null = null, requestId = randomUUID()) {
  return user.client.rpc("save_customer", { p_company: company, p_id: id as string, p_request_id: requestId, p_data: data as never });
}
export const phone = (value: string, is_primary = true) => ({ type: "phone", value, is_primary });
