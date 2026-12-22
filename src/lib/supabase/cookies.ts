// The browser never talks to Supabase directly, so scripts do not need the session cookie.
export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: (process.env.APP_URL ?? "").startsWith("https://"),
  path: "/",
} as const;
