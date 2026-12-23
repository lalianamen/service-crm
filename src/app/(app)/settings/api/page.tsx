import { getFormatter, getTranslations } from "next-intl/server";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { ApiKeyForm, CopyField, WebhookForm } from "@/features/settings/api-forms";
import { env } from "@/lib/env";
import type en from "../../../../../messages/en.json";
import { removeWebhook, revokeApiKey } from "@/server/api-key-actions";
import { getConnections } from "@/server/api-keys";
import { requireCompany } from "@/server/context";
import { operations } from "@/server/operations";

const DOCS = "https://github.com/lalianamen/service-crm/blob/main/docs/api.md";

export async function generateMetadata() {
  return { title: (await getTranslations("settings"))("api") };
}

export default async function ApiPage() {
  const { company } = await requireCompany(["owner"]);
  const { keys, hooks } = await getConnections();
  const [t, format] = await Promise.all([getTranslations("api"), getFormatter()]);
  const day = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone: company.timezone });
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="grid gap-4">
        <Panel title={t("keys")}>
          <p className="mb-4 text-muted-foreground">{t("keysHint")}</p>
          {keys.length > 0 && (
            <ul className="mb-4 divide-y rounded-lg border">
              {keys.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-semibold break-words">{k.name}</span>
                    <span className="block text-sm text-muted-foreground">{k.prefix}…, {t(k.can_write ? "write" : "read")}</span>
                    <span className="block text-sm text-muted-foreground">{k.last_used_at ? t("used", { date: day(k.last_used_at) }) : t("neverUsed")}</span>
                  </span>
                  <ConfirmAction label={t("revoke")} title={t("revokeTitle", { name: k.name })} hint={t("revokeHint")} fields={{ id: k.id }} action={revokeApiKey} variant="outline" size="sm" />
                </li>
              ))}
            </ul>
          )}
          <ApiKeyForm />
        </Panel>
        <Panel title={t("assistant")}>
          <p className="mb-3">{t("assistantHint")}</p>
          <CopyField value={`${env.appUrl}/api/mcp`} label={t("assistantUrl")} />
          <p className="mt-3 text-sm text-muted-foreground">{t("assistantLimits")}</p>
        </Panel>
        <Panel title={t("hooks")}>
          <p className="mb-4 text-muted-foreground">{t("hooksHint")}</p>
          {hooks.length > 0 && (
            <ul className="mb-4 divide-y rounded-lg border">
              {hooks.map((h) => (
                <li key={h.id} className="grid gap-2 px-3 py-3">
                  <span className="font-semibold break-all">{h.url}</span>
                  <span className="text-sm text-muted-foreground">{h.events.map((e) => t(`event.${e.replace(".", "_") as keyof typeof en.api.event}`)).join(", ")}</span>
                  {h.code !== null && <span className={`text-sm ${h.code >= 200 && h.code < 300 ? "text-muted-foreground" : "text-destructive"}`}>{h.code >= 200 && h.code < 300 ? t("hookOk") : h.code ? t("hookBad", { code: h.code }) : t("hookSilent")}</span>}
                  {Number(h.waiting) > 0 && <span className="text-sm text-muted-foreground">{t("hookWaiting", { count: Number(h.waiting) })}</span>}
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-4">{t("secret")}</summary>
                    <CopyField value={h.secret} label={t("secret")} />
                  </details>
                  <span><ConfirmAction label={t("removeHook")} title={t("removeHookTitle")} hint={t("removeHookHint")} fields={{ id: h.id }} action={removeWebhook} variant="outline" size="sm" /></span>
                </li>
              ))}
            </ul>
          )}
          <WebhookForm />
        </Panel>
        <Panel title={t("docs")}>
          <p className="mb-3">{t("docsHint")} <a href={DOCS} target="_blank" rel="noreferrer" className="underline underline-offset-4">{t("docsLink")}</a></p>
          <CopyField value={`${env.appUrl}/api/v1`} label={t("docs")} />
          <ul className="mt-3 grid gap-2 text-sm">
            {operations.map((o) => (
              <li key={o.name}><code className="font-semibold break-all">{o.method} /{o.path}</code><span className="block text-muted-foreground">{o.about}</span></li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
