import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { PriceImport } from "@/features/price/price-import";
import { priceListSchema } from "@/schemas/price";
import { MANAGERS, requireCompany } from "@/server/context";

export default async function ImportPage({ searchParams }: PageProps<"/price-book/import">) {
  await requireCompany(MANAGERS);
  const { kind } = priceListSchema.parse(await searchParams);
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={`${t("price.import")}: ${t(`kinds.${kind}`)}`} />
      <PriceImport kind={kind} />
    </>
  );
}
