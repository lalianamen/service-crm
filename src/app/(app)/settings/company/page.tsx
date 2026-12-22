import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { CompanyForm } from "@/features/settings/company-form";
import { requireCompany } from "@/server/context";

export default async function CompanyPage() {
  const { db, company } = await requireCompany(["owner"]);
  const data = await db((q) => q.selectFrom("companies").selectAll().where("id", "=", company.id).executeTakeFirstOrThrow());
  const t = await getTranslations("settings");
  return (
    <>
      <PageHeader title={t("company")} />
      <CompanyForm key={company.id} company={data} />
    </>
  );
}
