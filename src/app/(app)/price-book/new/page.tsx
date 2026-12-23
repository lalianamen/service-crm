import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { PriceForm } from "@/features/price/price-form";
import { priceListSchema } from "@/schemas/price";
import { getCategories } from "@/server/price";

export default async function NewPriceItemPage({ searchParams }: PageProps<"/price-book/new">) {
  const { kind } = priceListSchema.parse(await searchParams);
  const categories = await getCategories(kind);
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={`${t("price.new")}: ${t(`kinds.${kind}`)}`} />
      <PriceForm kind={kind} item={null} categories={categories} requestId={randomUUID()} />
    </>
  );
}
