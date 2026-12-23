import { getTranslations } from "next-intl/server";
import { ConfirmAction } from "@/components/confirm-action";
import { EmptyState, PageHeader, Panel } from "@/components/panel";
import { deleteTemplate } from "@/server/template-actions";
import { getTemplates } from "@/server/templates";

export default async function TemplatesPage() {
  const [{ templates }, t] = await Promise.all([getTemplates(), getTranslations()]);
  return (
    <>
      <PageHeader title={t("price.templates")} />
      {templates.length === 0 ? (
        <EmptyState title={t("templates.empty")} hint={t("templates.emptyHint")} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {templates.map((x) => (
            <Panel
              key={x.id}
              title={x.name}
              action={<ConfirmAction size="sm" label={t("common.delete")} title={t("templates.deleteConfirm", { name: x.name })} hint={t("templates.deleteHint")} fields={{ id: x.id }} action={deleteTemplate} />}
            >
              <ul>{x.items.map((i, k) => <li key={k} className="break-words">{i.name}{i.quantity !== "1" && ` × ${i.quantity}`}</li>)}</ul>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
