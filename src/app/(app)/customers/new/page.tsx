import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { CustomerForm, emptyCustomer } from "@/features/customers/customer-form";
import { env } from "@/lib/env";
import { getSources } from "@/server/customers";

export default async function NewCustomerPage() {
  const sources = await getSources();
  const t = await getTranslations("customers");
  return (
    <>
      <PageHeader title={t("new")} />
      <CustomerForm id={null} requestId={randomUUID()} initial={emptyCustomer} payer={null} sources={sources} addressSearch={env.geoapifyKey !== null} />
    </>
  );
}
