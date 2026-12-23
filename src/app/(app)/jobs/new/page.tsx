import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { draftKey } from "@/features/jobs/draft";
import { JobForm } from "@/features/jobs/job-form";
import { env } from "@/lib/env";
import { toLocalInput } from "@/lib/time";
import type { JobInput } from "@/schemas/job";
import { MANAGERS, requireCompany } from "@/server/context";
import { jobToInput } from "@/server/job-input";
import { getJob, getJobCustomer, getJobDefaults, getJobWords } from "@/server/jobs";
import { currentPrices } from "@/server/price";
import { getTemplates } from "@/server/templates";

/** ?done=1 a finished job · ?customer= for this customer · ?copy= the same job again · ?callback= a return under warranty */
export default async function NewJobPage({ searchParams }: PageProps<"/jobs/new">) {
  const { company, user } = await requireCompany(MANAGERS);
  const { done: isDone, customer: customerId, copy, callback } = await searchParams;
  const done = isDone === "1";
  const from = copy ?? callback;
  const source = typeof from === "string" ? await getJob(from) : null;
  const [{ people, taxRate }, customer, { templates, listed: templatePrices }, words, listed, t] = await Promise.all([
    getJobDefaults(),
    getJobCustomer(source?.customer_id ?? (typeof customerId === "string" ? customerId : undefined)),
    getTemplates(),
    getJobWords(),
    currentPrices(source?.items.map((i) => i.price_item_id) ?? []),
    getTranslations("jobs"),
  ]);
  const chosen = customer && !customer.do_not_service ? customer : null;
  const completed = done ? toLocalInput(new Date(), company.timezone) : "";
  const empty: JobInput = {
    customer_id: chosen?.id ?? null, new_customer: null, title: "", work_mode: company.work_mode,
    place: { street: "", unit: "", city: "", state: "CA", zip: "", note: "" }, scheduled: "", completed, paid: "", estimate: null,
    note: "", source: "", job_type: "", tags: "", asset_id: null, new_asset: null, callback_of: null,
    discount_type: "amount", discount: "", tax_rate: String(taxRate), assignees: [], items: [],
  };
  return (
    <>
      <PageHeader title={t(done ? "newDone" : callback ? "callback" : "new")} />
      <JobForm
        key={`${done}:${chosen?.id}:${source?.id}`}
        job={null}
        done={done}
        requestId={randomUUID()}
        customerName={chosen?.name ?? ""}
        listed={{ ...templatePrices, ...listed }}
        people={people}
        addressSearch={env.geoapifyKey !== null}
        assistant={env.anthropicKey !== null}
        templates={templates}
        words={words}
        callbackNumber={callback ? source?.number : undefined}
        // opened for a certain customer or job, it must not bring back a draft for another one
        draftKey={chosen || source ? null : draftKey(company.id, user.id, done)}
        initial={source ? { ...jobToInput(source, listed, company.timezone, callback ? "callback" : "copy"), customer_id: chosen?.id ?? null } : empty}
      />
    </>
  );
}
