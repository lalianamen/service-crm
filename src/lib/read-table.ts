import { parseCsv } from "./csv";

/** Rows of a CSV or an Excel file, read in the browser. A date of Excel becomes "2026-01-31". */
export async function readTable(file: File): Promise<string[][]> {
  if (!/\.xlsx$/i.test(file.name)) return parseCsv(await file.text());
  const { readSheet } = await import("read-excel-file/browser");
  const rows = await readSheet(file);
  return rows.map((row) => row.map((cell) => (cell === null ? "" : cell instanceof Date ? cell.toISOString().replace(/T00:00:00.000Z$/, "") : String(cell)))).filter((row) => row.some((x) => x.trim()));
}
