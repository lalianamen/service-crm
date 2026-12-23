import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { parentOf } from "@/features/shell/parent";

const up = (address: string) => {
  const url = new URL(address, "http://x");
  return parentOf(url.pathname, url.searchParams);
};

it("leads one level up", () => {
  for (const [page, parent] of [
    ["/", null],
    ["/jobs", "/"],
    ["/settings", "/"],
    ["/search?q=a", "/"],
    ["/calls", "/leads"],
    ["/customers/7", "/customers"],
    ["/customers/7/edit", "/customers/7"],
    ["/customers/7/merge", "/customers/7"],
    ["/customers/7/merge?with=8", "/customers/7/merge"],
    ["/jobs/7/pick-list", "/jobs/7"],
    ["/jobs/7/edit?from=9", "/invoices/9"],
    ["/jobs/new?done=1", "/jobs"],
    ["/jobs/new?customer=7", "/customers/7"],
    ["/estimates/new?lead=7", "/leads/7"],
    ["/estimates/new?copy=7", "/estimates/7"],
    ["/jobs/new?callback=7", "/jobs/7"],
    ["/jobs/new?copy=//evil.example", "/jobs"],
    ["/price-book/new?kind=material", "/price-book?kind=material"],
    ["/settings/company", "/settings"],
    ["/settings/company?id=7", "/settings/companies"],
  ] as const)
    expect(up(page), page).toBe(parent);
});

it("every page has an existing page above it", () => {
  const pages = readdirSync("src/app/(app)", { recursive: true, encoding: "utf8" })
    .filter((f) => /(^|\/)page\.tsx$/.test(f))
    .map((f) => `/${f.replace(/\/?page\.tsx$/, "")}`);
  expect(pages.length).toBeGreaterThan(40);
  for (const page of pages.filter((p) => p !== "/")) expect(pages, page).toContain(parentOf(page, new URLSearchParams()));
});
