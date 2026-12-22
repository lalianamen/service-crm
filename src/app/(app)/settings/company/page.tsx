import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { CompanyForm } from "@/features/settings/company-form";
import { requireCompany } from "@/server/context";

export default async function CompanyPage() {
  const { supabase, company } = await requireCompany(["owner"]);
  const { data, error } = await supabase.from("companies").select("*").eq("id", company.id).single();
  if (error) throw error;
  const t = await getTranslations("settings");
  return (
    <>
      <PageHeader title={t("company")} />
      <CompanyForm key={company.id} company={data} />
    </>
  );
}
