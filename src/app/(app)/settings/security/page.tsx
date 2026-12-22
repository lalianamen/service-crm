import { getTranslations } from "next-intl/server";
import { PageHeader, Panel } from "@/components/panel";
import { TwoFactorDisable, TwoFactorSetup } from "@/features/settings/two-factor-form";
import { requireCompany } from "@/server/context";

export default async function SecurityPage() {
  const { user } = await requireCompany();
  const t = await getTranslations("security");
  return (
    <>
      <PageHeader title={t("title")} />
      <Panel title={t("twoFactor")} className="max-w-xl">
        {user.twoFactor ? <TwoFactorDisable /> : <TwoFactorSetup />}
      </Panel>
    </>
  );
}
