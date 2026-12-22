import "server-only";
import { timingSafeEqual } from "node:crypto";
import { sql } from "kysely";
import type { MemberRole } from "@/lib/database.types";
import { asUser } from "@/lib/db";
import { env } from "@/lib/env";
import { hasUsers } from "./auth";

export async function previewInvitation(token: string) {
  return asUser(null, async (db) => {
    const { rows } = await sql<{ company_name: string; role: MemberRole }>`select * from invitation_preview(${token})`.execute(db);
    return rows[0] ?? null;
  });
}

/**
 * Registration is closed for strangers. It opens by an invitation link, and once for the first
 * owner by the secret setup link.
 */
export async function maySignUp(next: string, setup: unknown): Promise<boolean> {
  if (env.openSignup) return true;
  const token = /^\/invite\/([\w-]{1,100})$/.exec(next)?.[1];
  if (token) return (await previewInvitation(token)) !== null;
  if (typeof setup !== "string" || !env.setupToken) return false;
  const [given, expected] = [Buffer.from(setup), Buffer.from(env.setupToken)];
  return given.length === expected.length && timingSafeEqual(given, expected) && !(await hasUsers());
}
