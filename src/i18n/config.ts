export const locales = ["ru", "en"] as const;
export type Locale = (typeof locales)[number];
export const LOCALE_COOKIE = "crm_locale";

export function pickLocale(cookie: string | undefined, acceptLanguage: string | null): Locale {
  if (cookie === "ru" || cookie === "en") return cookie;
  const first = (acceptLanguage ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("ru") ? "ru" : "en";
}
