import { describe, expect, it } from "vitest";
import { pickLocale } from "@/i18n/config";
import { safeNext } from "@/lib/paths";
import { formatPhone, phoneHref } from "@/lib/phone";
import en from "../../messages/en.json";
import ru from "../../messages/ru.json";

describe("safeNext", () => {
  it("lets only local paths through", () => {
    expect(safeNext("/invite/abc?x=1")).toBe("/invite/abc?x=1");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/a\\b", "/\t/evil.example", "evil", undefined, ["/a"]])
      expect(safeNext(bad)).toBe("/");
  });
});

it("formats US phones and leaves others alone", () => {
  expect(formatPhone("3235550100")).toBe("(323) 555-0100");
  expect(formatPhone("+1 323-555-0100")).toBe("(323) 555-0100");
  expect(formatPhone("+374 10 555010")).toBe("+374 10 555010");
  expect(phoneHref("tel", "+1 (323) 555-0100")).toBe("tel:+13235550100");
});

it("picks the saved language, then the browser language", () => {
  expect(pickLocale("ru", "en-US")).toBe("ru");
  expect(pickLocale(undefined, "ru-RU,ru;q=0.9")).toBe("ru");
  expect(pickLocale("xx", "de")).toBe("en");
});

it("both languages have the same texts", () => {
  const keys = (value: object, prefix = ""): string[] =>
    Object.entries(value).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${prefix}${k}.`) : [prefix + k]));
  expect(keys(ru)).toEqual(keys(en));
});
