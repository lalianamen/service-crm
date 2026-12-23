import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { HistoryList } from "@/features/customers/history-list";
import { PriceForm } from "@/features/price/price-form";
import { requireCompany } from "@/server/context";
import { getHistory } from "@/server/customers";
import { getCategories, getPriceItem, getSuppliers } from "@/server/price";
import { setPriceItemDeleted } from "@/server/price-actions";

export default async function PriceItemPage({ params }: PageProps<"/price-book/[id]">) {
  const { id } = await params;
  const item = await getPriceItem(id);
  const [{ company }, categories, suppliers, history, t] = await Promise.all([
    requireCompany(),
    getCategories(item.kind),
    getSuppliers(),
    getHistory({ type: "price_item", id: item.id }, 20),
    getTranslations(),
  ]);
  return (
    <>
      <PageHeader title={`${t("price.editTitle")}: ${t(`kinds.${item.kind}`)}`} />
      <div className="grid gap-4">
        {item.deleted_at && <p className="rounded-xl bg-warning p-4 text-warning-foreground">{t("price.deleted")}</p>}
        <PriceForm kind={item.kind} item={item} categories={categories} suppliers={suppliers.map((s) => s.name)} requestId={randomUUID()} />
        <Panel title={t("customers.history")}>
          <HistoryList events={history} timezone={company.timezone} limit={20} />
        </Panel>
        {!item.deleted_at && (
          <div>
            <ConfirmAction
              label={t("common.delete")}
              title={t("price.deleteConfirm", { name: item.name })}
              hint={t("price.deleteHint")}
              fields={{ id: item.id, deleted: "true" }}
              action={setPriceItemDeleted}
            />
          </div>
        )}
      </div>
    </>
  );
}
