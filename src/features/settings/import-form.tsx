"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { guessState, importFields, importKinds, requiredFields, statesOf, type ImportField, type ImportKind, type ImportRow } from "@/domain/import";
import { formatCents } from "@/domain/money";
import { readTable } from "@/lib/read-table";
import { MAX_ROWS, type ImportReport } from "@/schemas/import";
import { runImport } from "@/server/import-actions";
import type { ErrorCode } from "@/server/result";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";

const plain = (text: string) => text.toLowerCase().replace(/[^a-zа-яё0-9]/g, "");
type Columns = Partial<Record<ImportField, number>>;

/** Only a header equal to the name of a field is filled in, everything else is up to the person. */
function match(kind: ImportKind, headers: string[]): Columns {
  const names = headers.map(plain);
  return Object.fromEntries(
    importFields[kind].flatMap((field) => {
      const at = names.findIndex((n) => n && [plain(field), plain(en.import.fields[field]), plain(ru.import.fields[field]), plain(`${kind.slice(0, -1)} ${field}`)].includes(n));
      return at < 0 ? [] : [[field, at]];
    }),
  );
}

export function ImportForm() {
  const t = useTranslations("import");
  const [kind, setKind] = useState<ImportKind>("customers");
  const [file, setFile] = useState("");
  const [table, setTable] = useState<string[][]>();
  const [columns, setColumns] = useState<Columns>({});
  const [states, setStates] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ report: ImportReport; dry: boolean }>();
  const [error, setError] = useState<ErrorCode>();
  const [pending, start] = useTransition();

  const change = (next: Partial<{ kind: ImportKind; table: string[][]; columns: Columns }>) => {
    const [k, rows] = [next.kind ?? kind, next.table ?? table];
    setResult(undefined);
    setError(undefined);
    setKind(k);
    if (rows) {
      setTable(rows);
      setColumns(next.columns ?? match(k, rows[0]));
    }
  };
  const open = async (chosen: File) => {
    const rows = await readTable(chosen).catch(() => []);
    if (rows.length < 2) {
      setTable(undefined);
      return setError("bad_table");
    }
    setFile(chosen.name);
    change({ table: rows });
  };

  const missing = requiredFields[kind].filter((group) => !group.some((f) => columns[f] !== undefined));
  const words = kind in statesOf && columns.status !== undefined && table ? [...new Set(table.slice(1).map((row) => (row[columns.status!] ?? "").trim()).filter(Boolean))].slice(0, 30) : [];
  const stateKind = kind as keyof typeof statesOf;
  const stateName = useStateNames();
  const unused = table?.[0].filter((h, i) => h.trim() && !Object.values(columns).includes(i)) ?? [];
  const run = (dry: boolean) =>
    start(async () => {
      setError(undefined);
      const rows: ImportRow[] = table!.slice(1).map((row) => Object.fromEntries(Object.entries(columns).map(([f, i]) => [f, (row[i] ?? "").slice(0, 10_000)])));
      const answer = await runImport({ kind, file, dry, rows, states: Object.fromEntries(words.map((w) => [w, states[`${kind}:${w}`] ?? guessState(stateKind, w)])) }).catch(() => ({ error: "unknown" as const }));
      if ("error" in answer) {
        setResult(undefined);
        setError(answer.error);
      } else setResult({ report: answer.report, dry });
    });

  return (
    <div className="grid gap-4">
      <Panel>
        <p className="mb-4 text-muted-foreground">{t("intro")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="kind" label={t("kind")}>
            <NativeSelect id="kind" className="w-full" value={kind} onChange={(e) => change({ kind: e.target.value as ImportKind })}>
              {importKinds.map((k) => <Option key={k} value={k}>{t(`kinds.${k}`)}</Option>)}
            </NativeSelect>
          </Field>
          <Field id="file" label={t("file")}>
            <Input id="file" type="file" accept=".csv,.xlsx" onChange={(e) => e.target.files?.[0] && void open(e.target.files[0])} />
          </Field>
        </div>
      </Panel>
      {table && (
        <Panel title={t("columns")}>
          <p className="mb-3 text-sm text-muted-foreground">{t("columnsHint")}</p>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {importFields[kind].map((f) => (
              <Field key={f} id={`column-${f}`} label={t(`fields.${f}`)} hint={columns[f] !== undefined ? table.slice(1).map((r) => r[columns[f]!]?.trim()).find(Boolean)?.slice(0, 60) : undefined}>
                <NativeSelect
                  id={`column-${f}`}
                  className="w-full"
                  value={columns[f] ?? -1}
                  onChange={(e) => {
                    const next = { ...columns, [f]: Number(e.target.value) };
                    if (next[f]! < 0) delete next[f];
                    change({ columns: next });
                  }}
                >
                  <Option value={-1}>–</Option>
                  {table[0].map((header, i) => <Option key={i} value={i}>{header.trim() || `№${i + 1}`}</Option>)}
                </NativeSelect>
              </Field>
            ))}
          </div>
          {unused.length > 0 && <p className="mt-4 text-sm break-words text-muted-foreground">{t("unused", { columns: unused.join(", ") })}</p>}
        </Panel>
      )}
      {table && words.length > 0 && (
        <Panel title={t("states")}>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {words.map((w, i) => (
              <Field key={w} id={`state-${i}`} label={w}>
                <NativeSelect
                  id={`state-${i}`}
                  className="w-full"
                  value={states[`${kind}:${w}`] ?? guessState(stateKind, w)}
                  onChange={(e) => {
                    setResult(undefined);
                    setStates({ ...states, [`${kind}:${w}`]: e.target.value });
                  }}
                >
                  {statesOf[stateKind].map((s) => <Option key={s} value={s}>{stateName(stateKind, s)}</Option>)}
                </NativeSelect>
              </Field>
            ))}
          </div>
        </Panel>
      )}
      {table && missing.map((group) => <p key={group[0]} role="alert" className="text-destructive">{t("missing", { fields: group.map((f) => t(`fields.${f}`)).join(` ${t("or")} `) })}</p>)}
      {table && table.length - 1 > MAX_ROWS && <p role="alert" className="text-destructive">{t("tooMany", { max: MAX_ROWS })}</p>}
      {error && <FormMessage state={{ error }} />}
      {result && <Report {...result} />}
      {table && !missing.length && table.length - 1 <= MAX_ROWS && (!result || result.dry) && (
        <div className="flex flex-wrap gap-3">
          <Button size="lg" variant={result ? "outline" : "default"} disabled={pending} onClick={() => run(true)}>{pending && !result ? t("checking") : t("check")}</Button>
          {result && result.report.created > 0 && <Button size="lg" disabled={pending} onClick={() => run(false)}>{pending ? t("running") : t("run")}</Button>}
        </div>
      )}
    </div>
  );
}

function useStateNames() {
  const t = useTranslations();
  return (kind: keyof typeof statesOf, state: string) =>
    kind === "jobs" ? t(`statuses.${state as "completed"}`) : kind === "estimates" ? t(`estimates.tabs.${state as "won"}`) : state === "void" ? t("payStatuses.void") : state === "draft" ? t("invoices.notSent") : t("send.done");
}

export function Report({ report: r, dry }: { report: ImportReport; dry: boolean }) {
  const t = useTranslations("import");
  const same = r.file_cents === r.made_cents;
  const facts = [
    [t("rows"), r.rows], [t("created"), r.created], ...(r.skipped ? [[t("skipped"), r.skipped]] : []), ...(r.new_customers ? [[t("newCustomers"), r.new_customers]] : []), ...(r.new_jobs ? [[t("newJobs"), r.new_jobs]] : []),
    ...(r.file_cents || r.made_cents ? [[t("fileSum"), formatCents(r.file_cents)], [t("madeSum"), formatCents(r.made_cents)]] : []), ...(r.paid_cents ? [[t("paidSum"), formatCents(r.paid_cents)]] : []),
  ];
  const list = (items: ImportReport["errors"]) => (
    <ul className="grid gap-1 text-sm">
      {[...new Set(items.map((x) => x.code))].map((code) => ({ code, all: items.filter((x) => x.code === code) })).map(({ code, all }) => (
        <li key={code} className="break-words">
          {t("line", { rows: all.slice(0, 15).map((x) => x.row).join(", ") })}{all.length > 15 && ` ${t("more", { count: all.length - 15 })}`}: {t(`problems.${code}`)}
        </li>
      ))}
    </ul>
  );
  return (
    <Panel title={t(dry ? "checked" : "finished")}>
      <div role="status" className="grid gap-4">
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums md:max-w-md">
          {facts.map(([name, value]) => <div key={name} className="contents"><dt>{name}</dt><dd className="text-right font-semibold">{value}</dd></div>)}
        </dl>
        {(r.file_cents > 0 || r.made_cents > 0) && <p className={same ? "text-success-foreground" : "rounded-lg bg-warning px-3 py-2 text-warning-foreground"}>{t(same ? "match" : "differ")}</p>}
        {r.errors.length > 0 && <div className="grid gap-1 rounded-lg bg-destructive/10 p-3 text-destructive"><p className="font-semibold">{t("errors")}</p>{list(r.errors)}</div>}
        {r.warnings.length > 0 && <div className="grid gap-1 rounded-lg bg-warning p-3 text-warning-foreground"><p className="font-semibold">{t("warnings")}</p>{list(r.warnings)}</div>}
      </div>
    </Panel>
  );
}
