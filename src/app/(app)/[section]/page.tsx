import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader } from "@/components/panel";
import { navFor } from "@/features/shell/nav";
import { requireCompany } from "@/server/context";

/** Menu sections that later stages build. */
export default async function SoonPage({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  const { company } = await requireCompany();
  const item = navFor(company.role).find((i) => i.href === `/${section}` && i.stage);
  if (!item?.stage) notFound();
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={t(`nav.${item.key}`)} />
      <EmptyState title={t("soon.title")} hint={t("soon.text", { stage: item.stage })} />
    </>
  );
}
