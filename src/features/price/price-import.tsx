"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { formatCents, parseCents } from "@/domain/money";
import { parseCsv } from "@/lib/csv";
import type { ItemKind } from "@/schemas/job";
import { MAX_IMPORT, type ImportInput } from "@/schemas/price";
import { priceColumns, type PriceColumn } from "@/schemas/price-columns";
import { importPrices } from "@/server/price-actions";
import type { ErrorCode } from "@/server/result";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";

async function readTable(file: File): Promise<string[][]> {
  if (!/\.xlsx$/i.test(file.name)) return parseCsv(await file.text());
  const { readSheet } = await import("read-excel-file/browser");
  const rows = await readSheet(file);
  return rows.map((row) => row.map((cell) => (cell === null ? "" : String(cell)))).filter((row) => row.some((x) => x.trim()));
}

/** A file is read in the browser. The person says which column is what; only the headers of our own export are recognised. */
export function PriceImport({ kind, suppliers }: { kind: ItemKind; suppliers: string[] }) {
  const t = useTranslations();
  const [table, setTable] = useState<string[][]>();
  const [columns, setColumns] = useState<Record<PriceColumn, number>>();
  const [error, setError] = useState<ErrorCode>();
  const [result, setResult] = useState<{ added: number; updated: number }>();
  const [supplier, setSupplier] = useState("");
  const [pending, start] = useTransition();

  const open = async (file: File) => {
    setError(undefined);
    setResult(undefined);
    const rows = await readTable(file).catch(() => []);
    if (rows.length < 2) {
      setTable(undefined);
      return setError("bad_table");
    }
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    setColumns(Object.fromEntries(priceColumns.map((c) => [c, headers.findIndex((h) => h === en.priceColumns[c].toLowerCase() || h === ru.priceColumns[c].toLowerCase())])) as Record<PriceColumn, number>);
    setTable(rows);
  };

  const used = priceColumns.filter((c) => c !== "supplier" || kind !== "service");
  const rows: ImportInput["rows"] = [];
  const bad: number[] = [];
  if (table && columns && columns.name >= 0)
    table.slice(1).forEach((row, i) => {
      const text = (c: PriceColumn) => (columns[c] < 0 ? null : (row[columns[c]] ?? "").trim());
      const money = (c: PriceColumn) => parseCents((text(c) ?? "").replace(/^\$\s*/, ""));
      const [name, price, cost] = [text("name"), money("price"), money("cost")];
      if (!name || price === undefined || cost === undefined) bad.push(i + 2);
      else rows.push({ name, description: text("description"), category: text("category"), code: text("code"), unit: text("unit"), price_cents: price, cost_cents: cost, supplier: kind === "service" ? null : text("supplier") || supplier.trim() || null });
    });
  const tooMany = rows.length > MAX_IMPORT;

  if (result)
    return (
      <Panel>
        <p role="status" className="mb-4">{t("price.imported", result)}</p>
        <Link href={`/price-book?kind=${kind}`} className={buttonClass()}>{t("nav.priceBook")}</Link>
      </Panel>
    );
  return (
    <div className="grid gap-4">
      <Panel>
        <Field id="file" label={t("price.importFile")} hint={t("price.importHint")}>
          <Input id="file" type="file" accept=".csv,.xlsx" onChange={(e) => e.target.files?.[0] && void open(e.target.files[0])} />
        </Field>
      </Panel>
      {table && columns && (
        <>
          <Panel title={t("price.columns")}>
            <p className="mb-3 text-sm text-muted-foreground">{t("price.columnsHint")}</p>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {used.map((c) => (
                <Field key={c} id={`column-${c}`} label={t(`priceColumns.${c}`)}>
                  <NativeSelect id={`column-${c}`} className="w-full" value={columns[c]} onChange={(e) => setColumns({ ...columns, [c]: Number(e.target.value) })}>
                    <Option value={-1}>{t("price.noColumn")}</Option>
                    {table[0].map((header, i) => <Option key={i} value={i}>{header.trim() || `№${i + 1}`}</Option>)}
                  </NativeSelect>
                </Field>
              ))}
            </div>
            {kind !== "service" && (
              <Field id="supplier" label={t("price.fileSupplier")} hint={t("price.fileSupplierHint")} className="mt-4 md:max-w-sm">
                <Input id="supplier" value={supplier} maxLength={100} list="suppliers" autoComplete="off" onChange={(e) => setSupplier(e.target.value)} />
                <datalist id="suppliers">{suppliers.map((x) => <option key={x} value={x} />)}</datalist>
              </Field>
            )}
          </Panel>
          {columns.name >= 0 && (
            <Panel title={t("price.preview")}>
              <ul className="divide-y">
                {rows.slice(0, 10).map((r, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0 break-words">{r.name}{r.category && <span className="block text-sm text-muted-foreground">{r.category}</span>}</span>
                    <span className="text-right tabular-nums">
                      {r.price_cents === null ? t("price.noPrice") : formatCents(r.price_cents)}
                      {r.supplier && r.cost_cents !== null && <span className="block text-sm text-muted-foreground">{r.supplier}: {formatCents(r.cost_cents)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted-foreground">{t("price.found", { count: rows.length })}. {t("price.importRule")}</p>
              {bad.length > 0 && <p role="alert" className="mt-2 text-sm text-destructive">{t("price.badRows", { count: bad.length, rows: bad.slice(0, 10).join(", ") })}</p>}
              {tooMany && <p role="alert" className="mt-2 text-sm text-destructive">{t("price.tooMany", { max: MAX_IMPORT })}</p>}
            </Panel>
          )}
        </>
      )}
      {error && <FormMessage state={{ error }} />}
      {rows.length > 0 && !tooMany && (
        <Button
          size="lg"
          className="md:justify-self-start"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const done = await importPrices({ kind, rows }).catch(() => ({ error: "unknown" as const }));
              if ("error" in done) setError(done.error);
              else setResult(done);
            })
          }
        >
          {pending ? t("common.saving") : t("price.importRun", { count: rows.length })}
        </Button>
      )}
    </div>
  );
}
