import { getTranslations } from "next-intl/server";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { CopyField } from "@/features/settings/api-forms";
import { LineForm } from "@/features/settings/line-form";
import { env } from "@/lib/env";
import { formatPhone } from "@/lib/phone";
import { deleteLine } from "@/server/call-actions";
import { getLines } from "@/server/calls";

export async function generateMetadata() {
  return { title: (await getTranslations("settings"))("phone") };
}

export default async function PhonePage() {
  const lines = await getLines();
  const t = await getTranslations("phone");
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="grid gap-4">
        <Panel>
          <p>{t("hint")}</p>
          {!env.twilioToken && <p className="mt-3 rounded-lg bg-warning px-3 py-2 text-warning-foreground">{t("off")}</p>}
          {!env.anthropicKey && <p className="mt-3 rounded-lg bg-warning px-3 py-2 text-warning-foreground">{t("noAssistant")}</p>}
          <p className="mt-3 text-sm text-muted-foreground">{t("consent")}</p>
        </Panel>
        {lines.map((line) => (
          <Panel
            key={line.id}
            title={formatPhone(line.number)}
            action={<ConfirmAction label={t("remove")} title={t("removeTitle", { number: formatPhone(line.number) })} hint={t("removeHint")} fields={{ id: line.id }} action={deleteLine} variant="outline" size="sm" />}
          >
            <LineForm line={line} />
          </Panel>
        ))}
        <Panel title={t("new")}><LineForm key={lines.length} line={null} /></Panel>
        <Panel title={t("setup")}>
          <ol className="mb-4 grid list-decimal gap-2 pl-5">
            {(["setup1", "setup2", "setup3"] as const).map((step) => <li key={step}>{t(step)}</li>)}
          </ol>
          <div className="grid gap-3">
            <div className="grid gap-1"><p className="text-sm font-medium">A call comes in, Webhook, HTTP POST</p><CopyField value={`${env.appUrl}/api/voice/incoming`} label="A call comes in" /></div>
            <div className="grid gap-1"><p className="text-sm font-medium">Call status changes, HTTP POST</p><CopyField value={`${env.appUrl}/api/voice/ended`} label="Call status changes" /></div>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">{t("price")}</p>
        </Panel>
      </div>
    </>
  );
}
