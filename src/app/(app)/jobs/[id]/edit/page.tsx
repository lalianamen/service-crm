import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { centsToInput } from "@/domain/money";
import { JobForm } from "@/features/jobs/job-form";
import { env } from "@/lib/env";
import { toLocalInput } from "@/lib/time";
import { MANAGERS, requireCompany } from "@/server/context";
import { getJob, getJobDefaults } from "@/server/jobs";
import { currentPrices } from "@/server/price";

export default async function EditJobPage({ params }: PageProps<"/jobs/[id]/edit">) {
  const { company } = await requireCompany(MANAGERS);
  const { id } = await params;
  const job = await getJob(id);
  if (job.deleted_at) redirect(`/jobs/${id}`);
  const [{ people }, listed, t] = await Promise.all([getJobDefaults(), currentPrices(job.items.map((i) => i.price_item_id)), getTranslations("jobs")]);
  const time = (iso: string | null) => (iso ? toLocalInput(iso, company.timezone) : "");
  const price = (cents: number) => (cents ? centsToInput(cents) : "");
  return (
    <>
      <PageHeader title={t("editTitle", { number: job.number })} />
      <JobForm
        job={{ id: job.id, updatedAt: job.updated_at }}
        done={job.status === "completed"}
        requestId={randomUUID()}
        customerName={job.customer.name}
        listed={listed}
        people={people}
        addressSearch={env.geoapifyKey !== null}
        draftKey={null}
        initial={{
          customer_id: job.customer_id,
          new_customer: null,
          title: job.title,
          work_mode: job.work_mode,
          place: { street: job.street, unit: job.unit, city: job.city, state: job.state, zip: job.zip, note: job.address_note },
          scheduled: time(job.scheduled_start),
          completed: job.status === "completed" ? time(job.completed_at) : "",
          note: job.note,
          discount_type: job.discount_type,
          discount: job.discount_value ? centsToInput(job.discount_value) : "",
          tax_rate: String(job.tax_rate),
          assignees: job.assignees.map((a) => a.user_id),
          items: job.items.map((item) => ({
            id: item.id,
            kind: item.kind,
            name: item.name,
            description: item.description,
            quantity: String(item.quantity),
            unit: item.unit,
            price: price(item.price_cents),
            cost: centsToInput(item.cost_cents),
            taxable: item.taxable,
            // an item that was removed from the price list can be offered for it again
            price_item_id: item.price_item_id && item.price_item_id in listed ? item.price_item_id : null,
            save_to_price: false,
            children: item.children.map((c) => ({ id: c.id, name: c.name, quantity: String(c.quantity), price: price(c.price_cents), taxable: c.taxable })),
          })),
        }}
      />
    </>
  );
}
