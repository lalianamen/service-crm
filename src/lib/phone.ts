/** (323) 555-0100 for US numbers, anything else as typed. */
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (digits.length !== 10 || (value.trim().startsWith("+") && !value.trim().startsWith("+1"))) return value;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function phoneHref(scheme: "tel" | "sms", value: string): string {
  return `${scheme}:${value.trim().startsWith("+") ? "+" : ""}${value.replace(/\D/g, "")}`;
}

/** What to look for: a phone typed as (323) 555-01 is found by its digits, anything else stays as typed. */
export const searchText = (query: string) => (/^[\d\s()+.-]+$/.test(query) && query.replace(/\D/g, "").length >= 6 ? query.replace(/\D/g, "") : query);
