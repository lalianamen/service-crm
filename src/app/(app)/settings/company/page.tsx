import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { CompanyForm } from "@/features/settings/company-form";
import { LogoForm } from "@/features/settings/logo-form";
import { requireCompany } from "@/server/context";
import { getLogo } from "@/server/documents";

export default async function CompanyPage() {
  const { db, company } = await requireCompany(["owner"]);
  const { data, logo } = await db(async (q) => {
    const data = await q.selectFrom("companies").selectAll().where("id", "=", company.id).executeTakeFirstOrThrow();
    return { data, logo: await getLogo(q, data.logo_id) };
  });
  const t = await getTranslations("settings");
  return (
    <>
      <PageHeader title={t("company")} />
      <LogoForm key={`logo-${company.id}`} logo={logo} />
      <CompanyForm key={company.id} company={data} />
    </>
  );
}
