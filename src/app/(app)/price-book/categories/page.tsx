import { getTranslations } from "next-intl/server";
import { Trash2 } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { LinkTabs } from "@/components/tabs";
import { NameForm } from "@/features/jobs/name-form";
import { itemKinds } from "@/schemas/job";
import { priceListSchema } from "@/schemas/price";
import { getCategories } from "@/server/price";
import { deleteCategory, saveCategory } from "@/server/price-actions";

export default async function CategoriesPage({ searchParams }: PageProps<"/price-book/categories">) {
  const { kind } = priceListSchema.parse(await searchParams);
  const [categories, t] = await Promise.all([getCategories(kind), getTranslations()]);
  return (
    <>
      <PageHeader title={t("price.categories")} />
      <LinkTabs label={t("price.kind")} tabs={itemKinds.map((k) => ({ href: `/price-book/categories?kind=${k}`, name: t(`kinds.${k}`), active: k === kind }))} />
      <Panel>
        <ul className="grid gap-3">
          {categories.map((c) => (
            <li key={c.id} className="grid grid-cols-[1fr_auto] items-start gap-2">
              <NameForm label={`${t("price.category")}: ${c.name}`} submit={t("common.save")} initial={c.name} max={100} fields={{ id: c.id, kind }} action={saveCategory} />
              <ConfirmAction
                variant="ghost"
                size="icon"
                icon={<Trash2 aria-hidden />}
                label={`${t("common.delete")}: ${c.name}`}
                title={t("price.deleteCategory", { name: c.name })}
                hint={t("price.deleteCategoryHint")}
                fields={{ id: c.id }}
                action={deleteCategory}
              />
            </li>
          ))}
          <li key={`new-${categories.length}`}>
            <NameForm label={t("price.newCategory")} submit={t("price.addCategory")} max={100} fields={{ id: "", kind }} action={saveCategory} />
          </li>
        </ul>
      </Panel>
    </>
  );
}
