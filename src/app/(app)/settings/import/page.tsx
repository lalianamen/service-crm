import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader, Panel } from "@/components/panel";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/domain/money";
import { importKinds, type ImportKind } from "@/domain/import";
import { ImportForm } from "@/features/settings/import-form";
import { UndoImport } from "@/features/settings/undo-import";
import { requireCompany } from "@/server/context";
import { getImports } from "@/server/import";

// a file of several thousand lines
export const maxDuration = 60;

export default async function ImportPage() {
  const { company } = await requireCompany(["owner"]);
  const [{ totals, imports }, t, format] = await Promise.all([getImports(), getTranslations("import"), getFormatter()]);
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="grid gap-4">
        <ImportForm />
        <Panel title={t("now")}>
          <p className="mb-3 text-sm text-muted-foreground">{t("nowHint")}</p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums md:max-w-md">
            {[
              ...importKinds.filter((k) => k !== "payments").map((k) => [t(`kinds.${k}`), totals[k as Exclude<ImportKind, "payments">]] as const),
              ...(["invoiced", "paid", "debt"] as const).map((k) => [t(k), formatCents(totals[k])] as const),
            ].map(([name, value]) => <div key={name} className="contents"><dt>{name}</dt><dd className="text-right font-semibold">{value}</dd></div>)}
          </dl>
        </Panel>
        {imports.length > 0 && (
          <Panel title={t("history")}>
            <ul className="divide-y">
              {imports.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block font-semibold break-words">{t(`kinds.${i.kind as ImportKind}`)}: {i.report.created}</span>
                    <span className="block text-sm break-words text-muted-foreground">{i.file_name}, {format.dateTime(new Date(i.created_at), { dateStyle: "medium", timeStyle: "short", timeZone: company.timezone })}</span>
                  </span>
                  {i.undone_at ? <Badge variant="outline">{t("undone")}</Badge> : <UndoImport id={i.id} name={i.file_name} />}
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}
