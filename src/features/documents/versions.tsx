import { getFormatter, getTranslations } from "next-intl/server";
import { ConfirmAction } from "@/components/confirm-action";
import { Panel } from "@/components/panel";
import { revokeLinks } from "@/server/send-actions";

/** Copies that customers received, and the links that still open. */
export async function Versions({ kind, id, revisions, links, changed, timezone }: {
  kind: "invoice" | "estimate";
  id: string;
  revisions: { version: number; created_at: string }[];
  links: number;
  changed: boolean;
  timezone: string;
}) {
  const t = await getTranslations("send");
  const format = await getFormatter();
  if (!revisions.length) return null;
  return (
    <Panel title={t("versions")}>
      <div className="grid gap-3">
        {changed && <p className="rounded-lg bg-warning px-3 py-2 text-warning-foreground">{t("changed")}</p>}
        <ul className="divide-y">
          {revisions.map((r) => (
            <li key={r.version}>
              <a href={`/${kind}s/${id}/pdf?version=${r.version}`} target="_blank" className="flex min-h-11 items-center justify-between gap-3 text-primary underline underline-offset-4">
                {t("version", { number: r.version })}
                <span className="text-sm text-muted-foreground">{format.dateTime(new Date(r.created_at), { dateStyle: "medium", timeStyle: "short", timeZone: timezone })}</span>
              </a>
            </li>
          ))}
        </ul>
        {links > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">{t("links", { count: links })}</span>
            <ConfirmAction size="sm" variant="outline" label={t("revoke")} title={t("revokeConfirm")} hint={t("revokeHint")} fields={{ kind, id }} action={revokeLinks} />
          </div>
        )}
      </div>
    </Panel>
  );
}
