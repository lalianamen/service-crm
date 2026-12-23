import { DbError } from "@/lib/db";

const KNOWN = [
  "not_found",
  "forbidden",
  "last_owner",
  "already_member",
  "invitation_invalid",
  "too_many_companies",
  "name_company_or_phone_required",
  "do_not_service",
  "job_changed",
  "bad_date",
  "bad_step",
  "bad_percent",
  "prices_changed",
  "refund_too_big",
  "has_refund",
  "name_required",
  "already_answered",
  "estimate_expired",
  "estimate_changed",
  "import_in_use",
] as const;
export type ErrorCode =
  | (typeof KNOWN)[number]
  | "invalid"
  | "credential_empty"
  | "credential_dates"
  | "name_taken"
  | "bad_file"
  | "bad_image"
  | "estimate_has_job"
  | "too_many_options"
  | "bad_email"
  | "mail_off"
  | "mail_failed"
  | "bad_table"
  | "too_many_files"
  | "upload_failed"
  | "unknown"
  | "bad_line"
  | "number_taken"
  | "bad_webhook"
  | "assistant_off"
  | "assistant_failed"
  | "assistant_limit"
  | "wrong_credentials"
  | "weak_password"
  | "wrong_password"
  | "passwords_differ"
  | "same_password"
  | "temporary_password_expired"
  | "wrong_code"
  | "signup_closed"
  | "email_taken"
  | "google_failed"
  | "google_no_account"
  | "google_not_connected"
  | "google_taken"
  | "too_many_attempts"
  | "link_expired";

export type FormState = { error?: ErrorCode; ok?: true; notice?: "check_email" };

/** Turns a database error into a code the interface can translate. */
export function errorCode(error: unknown): ErrorCode {
  if (!(error instanceof DbError)) {
    console.error("error", error instanceof Error ? error.name : "unknown");
    return "unknown";
  }
  const known = KNOWN.find((k) => error.message === k);
  if (known) return known;
  console.error("database error", error.code);
  return "unknown";
}
