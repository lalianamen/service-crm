import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { JobForm } from "@/features/jobs/job-form";
import { env } from "@/lib/env";
import { MANAGERS, requireCompany } from "@/server/context";
import { jobToInput } from "@/server/job-input";
import { getJob, getJobDefaults, getJobWords } from "@/server/jobs";
import { currentPrices } from "@/server/price";
import { getTemplates } from "@/server/templates";

export default async function EditJobPage({ params }: PageProps<"/jobs/[id]/edit">) {
  const { company } = await requireCompany(MANAGERS);
  const { id } = await params;
  const job = await getJob(id);
  if (job.deleted_at) redirect(`/jobs/${id}`);
  const [{ people }, listed, { templates, listed: templatePrices }, words, t] = await Promise.all([
    getJobDefaults(),
    currentPrices(job.items.map((i) => i.price_item_id)),
    getTemplates(),
    getJobWords(),
    getTranslations("jobs"),
  ]);
  return (
    <>
      <PageHeader title={t("editTitle", { number: job.number })} />
      <JobForm
        job={{ id: job.id, updatedAt: job.updated_at }}
        done={job.status === "completed"}
        requestId={randomUUID()}
        customerName={job.customer.name}
        listed={{ ...templatePrices, ...listed }}
        people={people}
        addressSearch={env.geoapifyKey !== null}
        assistant={env.anthropicKey !== null}
        draftKey={null}
        templates={templates}
        words={words}
        initial={jobToInput(job, listed, company.timezone, "edit")}
      />
    </>
  );
}
