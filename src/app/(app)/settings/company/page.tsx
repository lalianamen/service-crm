import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { PageHeader } from "@/components/panel";
import { CompanyForm } from "@/features/settings/company-form";
import { LogoForm } from "@/features/settings/logo-form";
import { requireCompany } from "@/server/context";
import { getLogo } from "@/server/documents";

/** ?id= for a company added to the base; without it the company the person works in */
export default async function CompanyPage({ searchParams }: PageProps<"/settings/company">) {
  const { db, company } = await requireCompany(["owner"]);
  const { id = company.id } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const { data, logo } = await db(async (q) => {
    const data = await q.selectFrom("companies").selectAll().where("id", "=", String(id)).executeTakeFirst();
    return { data, logo: await getLogo(q, data?.logo_id ?? null) };
  });
  if (!data || (data.id !== company.id && data.base_id !== company.id)) notFound();
  const t = await getTranslations("settings");
  return (
    <>
      <PageHeader title={data.base_id ? data.name : t("company")} />
      {data.base_id && <p className="mb-4 text-muted-foreground">{t("issuerPageHint")}</p>}
      <LogoForm key={`logo-${data.id}`} company={data.id} logo={logo} />
      <CompanyForm key={data.id} company={data} />
    </>
  );
}
