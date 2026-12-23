import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getAuth } from "./auth";
import type { ErrorCode } from "./result";

/** How the signed-in person can sign in: with a password, with Google, or both. */
export const getSignInMethods = cache(async () => {
  const accounts = await getAuth().api.listUserAccounts({ headers: await headers() });
  return {
    password: accounts.some((a) => a.providerId === "credential"),
    googleId: accounts.find((a) => a.providerId === "google")?.id ?? null,
  };
});

/** What went wrong on the way back from Google. The address can be typed by hand, so it only picks a text. */
export function googleError(code: unknown): ErrorCode | null {
  switch (code) {
    case undefined:
    // the person pressed "Cancel" at Google
    case "access_denied":
      return null;
    case "signup_disabled":
      return "google_no_account";
    case "account_not_linked":
      return "google_not_connected";
    case "account_already_linked_to_different_user":
      return "google_taken";
    default:
      return "google_failed";
  }
}
