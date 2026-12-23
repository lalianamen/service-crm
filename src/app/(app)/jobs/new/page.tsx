import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { draftKey } from "@/features/jobs/draft";
import { JobForm } from "@/features/jobs/job-form";
import { env } from "@/lib/env";
import { toLocalInput } from "@/lib/time";
import { MANAGERS, requireCompany } from "@/server/context";
import { getJobCustomer, getJobDefaults } from "@/server/jobs";

export default async function NewJobPage({ searchParams }: PageProps<"/jobs/new">) {
  const { company, user } = await requireCompany(MANAGERS);
  const params = await searchParams;
  const done = params.done === "1";
  const [{ people, taxRate }, customer, t] = await Promise.all([
    getJobDefaults(),
    getJobCustomer(typeof params.customer === "string" ? params.customer : undefined),
    getTranslations("jobs"),
  ]);
  const chosen = customer && !customer.do_not_service ? customer : null;
  return (
    <>
      <PageHeader title={t(done ? "newDone" : "new")} />
      <JobForm
        key={`${done}:${chosen?.id}`}
        job={null}
        done={done}
        requestId={randomUUID()}
        customerName={chosen?.name ?? ""}
        listed={{}}
        people={people}
        addressSearch={env.geoapifyKey !== null}
        // opened for a certain customer, it must not bring back a draft for another one
        draftKey={chosen ? null : draftKey(company.id, user.id, done)}
        initial={{
          customer_id: chosen?.id ?? null,
          new_customer: null,
          title: "",
          work_mode: company.work_mode,
          place: { street: "", unit: "", city: "", state: "CA", zip: "", note: "" },
          scheduled: "",
          completed: done ? toLocalInput(new Date(), company.timezone) : "",
          note: "",
          discount_type: "amount",
          discount: "",
          tax_rate: String(taxRate),
          assignees: [],
          items: [],
        }}
      />
    </>
  );
}
