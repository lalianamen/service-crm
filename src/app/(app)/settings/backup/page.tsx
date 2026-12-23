import { getFormatter, getTranslations } from "next-intl/server";
import { Download } from "lucide-react";
import { PageHeader, Panel } from "@/components/panel";
import { buttonClass } from "@/components/ui/button";
import { getBackups } from "@/server/backup";
import { addDays } from "@/server/invoices";

export default async function BackupPage() {
  const copies = await getBackups();
  const t = await getTranslations("backup");
  const format = await getFormatter();
  const stale = copies?.[0] && copies[0].day < addDays(new Date().toISOString().slice(0, 10), -2);
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="grid gap-4">
        <Panel>
          <p>{t("hint")}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("photos")}</p>
          {!copies ? <p className="mt-3 rounded-lg bg-warning px-3 py-2 text-warning-foreground">{t("off")}</p> : !copies.length ? <p className="mt-3">{t("none")}</p> : null}
          {stale && <p role="alert" className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-destructive">{t("stale")}</p>}
        </Panel>
        {copies && copies.length > 0 && (
          <Panel title={t("list")}>
            <ul className="divide-y">
              {copies.map((c) => (
                <li key={c.day} className="flex justify-between gap-3 py-2">
                  {format.dateTime(new Date(`${c.day}T00:00Z`), { dateStyle: "long", timeZone: "UTC" })}
                  <span className="text-muted-foreground tabular-nums">{t("size", { kb: Math.max(1, Math.round(c.bytes / 1024)) })}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel>
          <p className="mb-3">{t("downloadHint")}</p>
          <a href="/settings/backup/download" download className={buttonClass()}><Download aria-hidden />{t("download")}</a>
        </Panel>
      </div>
    </>
  );
}
