import { expect, it } from "vitest";
import { parseCsv, toCsv } from "@/lib/csv";
import { jobListSchema, jobQueryString, readTags } from "@/schemas/job";

it("a file comes back the way it was written", () => {
  const rows = [["Name", "Price"], ['Pipe 3/4", "long"', "12.5"], ["two\nlines", ""]];
  expect(parseCsv(toCsv(rows))).toEqual(rows);
});
it("reads files with other separators and empty lines", () => {
  expect(parseCsv("Название;Цена\r\nТруба;12,50\r\n\r\n")).toEqual([["Название", "Цена"], ["Труба", "12,50"]]);
});
it("a text cannot become a formula, a number stays a number", () => {
  expect(toCsv([["=HYPERLINK(1)", -5]])).toContain("'=HYPERLINK(1),-5");
});
it("tags are not doubled", () => expect(readTags(" urgent, Urgent ,, attic")).toEqual(["urgent", "attic"]));
it("wrong filters are dropped, right ones survive the address", () => {
  const query = jobListSchema.parse({ tab: "nope", from: "tomorrow", min: "abc", max: "200", tag: "attic", page: "2" });
  expect(query).toMatchObject({ tab: "all", from: "", min: "", max: "200" });
  expect(jobQueryString(query)).toBe("max=200&tag=attic");
});
