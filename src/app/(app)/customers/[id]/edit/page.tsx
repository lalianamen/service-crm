import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { CustomerForm } from "@/features/customers/customer-form";
import { env } from "@/lib/env";
import { getCustomer, getSources } from "@/server/customers";

export default async function EditCustomerPage({ params }: PageProps<"/customers/[id]/edit">) {
  const { id } = await params;
  const [customer, sources] = await Promise.all([getCustomer(id), getSources()]);
  if (customer.deleted_at) redirect(`/customers/${id}`);
  const t = await getTranslations("customers");
  return (
    <>
      <PageHeader title={t("editTitle")} />
      <CustomerForm
        id={customer.id}
        requestId={randomUUID()}
        payer={customer.billsTo}
        sources={sources}
        addressSearch={env.geoapifyKey !== null}
        initial={{
          first_name: customer.first_name,
          last_name: customer.last_name,
          company_name: customer.company_name,
          display_name: customer.display_name,
          type: customer.type,
          source: customer.source,
          payment_terms_days: customer.payment_terms_days?.toString() ?? "",
          do_not_service: customer.do_not_service,
          sms_consent: customer.sms_consent,
          email_consent: customer.email_consent,
          bills_to_customer_id: customer.bills_to_customer_id,
          contacts: customer.customer_contacts.map(({ id, type, label, value, is_primary }) => ({ id, type, label, value, is_primary })),
          addresses: customer.addresses.map(({ id, street, unit, city, state, zip, note, is_office }) => ({ id, street, unit, city, state, zip, note, is_office })),
        }}
      />
    </>
  );
}
