import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { PriceImport } from "@/features/price/price-import";
import { priceListSchema } from "@/schemas/price";
import { getSuppliers } from "@/server/price";

export default async function ImportPage({ searchParams }: PageProps<"/price-book/import">) {
  const { kind } = priceListSchema.parse(await searchParams);
  const [suppliers, t] = await Promise.all([getSuppliers(), getTranslations()]);
  return (
    <>
      <PageHeader title={`${t("price.import")}: ${t(`kinds.${kind}`)}`} />
      <PriceImport kind={kind} suppliers={suppliers.map((s) => s.name)} />
    </>
  );
}
