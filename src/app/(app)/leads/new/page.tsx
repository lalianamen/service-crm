import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { LeadForm } from "@/features/leads/lead-form";
import { MANAGERS, requireCompany } from "@/server/context";

export default async function NewLeadPage() {
  await requireCompany(MANAGERS);
  const t = await getTranslations("leads");
  return (
    <>
      <PageHeader title={t("new")} />
      <LeadForm requestId={randomUUID()} />
    </>
  );
}
