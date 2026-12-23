import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { PriceForm } from "@/features/price/price-form";
import { priceListSchema } from "@/schemas/price";
import { getCategories, getSuppliers } from "@/server/price";

export default async function NewPriceItemPage({ searchParams }: PageProps<"/price-book/new">) {
  const { kind } = priceListSchema.parse(await searchParams);
  const [categories, suppliers, t] = await Promise.all([getCategories(kind), getSuppliers(), getTranslations()]);
  return (
    <>
      <PageHeader title={`${t("price.new")}: ${t(`kinds.${kind}`)}`} />
      <PriceForm kind={kind} item={null} categories={categories} suppliers={suppliers.map((s) => s.name)} requestId={randomUUID()} />
    </>
  );
}
