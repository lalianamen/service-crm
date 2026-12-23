import { getTranslations } from "next-intl/server";
import { Trash2 } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { NameForm } from "@/features/jobs/name-form";
import { getSuppliers } from "@/server/price";
import { deleteSupplier, saveSupplier } from "@/server/price-actions";

export default async function SuppliersPage() {
  const [suppliers, t] = await Promise.all([getSuppliers(), getTranslations("price")]);
  const common = await getTranslations("common");
  return (
    <>
      <PageHeader title={t("suppliers")} />
      <Panel>
        <p className="mb-4 text-sm text-muted-foreground">{t("suppliersHint")}</p>
        <ul className="grid gap-3">
          {suppliers.map((s) => (
            <li key={s.id} className="grid grid-cols-[1fr_auto] items-start gap-2">
              <div className="grid gap-1">
                <NameForm label={`${t("supplier")}: ${s.name}`} submit={common("save")} initial={s.name} max={100} fields={{ id: s.id }} action={saveSupplier} />
                <p className="text-sm text-muted-foreground">{t("found", { count: s.items ?? 0 })}</p>
              </div>
              <ConfirmAction
                variant="ghost"
                size="icon"
                icon={<Trash2 aria-hidden />}
                label={`${common("delete")}: ${s.name}`}
                title={t("deleteSupplier", { name: s.name })}
                hint={t("deleteSupplierHint")}
                fields={{ id: s.id }}
                action={deleteSupplier}
              />
            </li>
          ))}
          <li key={`new-${suppliers.length}`}>
            <NameForm label={t("newSupplier")} submit={t("addCategory")} max={100} fields={{ id: "" }} action={saveSupplier} />
          </li>
        </ul>
      </Panel>
    </>
  );
}
