const KNOWN = [
  "not_found",
  "forbidden",
  "last_owner",
  "already_member",
  "invitation_invalid",
  "too_many_companies",
  "name_company_or_phone_required",
] as const;
export type ErrorCode =
  | (typeof KNOWN)[number]
  | "invalid"
  | "unknown"
  | "wrong_credentials"
  | "weak_password"
  | "email_taken"
  | "too_many_attempts"
  | "link_expired";

export type FormState = { error?: ErrorCode; ok?: true; notice?: "check_email" };

/** Turns a database error into a code the interface can translate. */
export function errorCode(error: { message: string; code?: string }): ErrorCode {
  const known = KNOWN.find((k) => error.message === k);
  if (known) return known;
  // Only the code goes to the log: messages may quote customer data.
  console.error("database error", error.code ?? "no code");
  return "unknown";
}
