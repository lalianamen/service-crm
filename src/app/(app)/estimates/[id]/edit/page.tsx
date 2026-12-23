import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { JobForm } from "@/features/jobs/job-form";
import { env } from "@/lib/env";
import { MANAGERS, requireCompany } from "@/server/context";
import { getIssuers } from "@/server/documents";
import { estimateToInput, getEstimate } from "@/server/estimates";
import { getJobWords } from "@/server/jobs";
import { currentPrices } from "@/server/price";
import { getTemplates } from "@/server/templates";

/** The whole estimate with all its options. ?add=1 begins with one more option, like the last one */
export default async function EditEstimatePage({ params, searchParams }: PageProps<"/estimates/[id]/edit">) {
  const { company } = await requireCompany(MANAGERS);
  const [{ id }, { add }] = await Promise.all([params, searchParams]);
  const estimate = await getEstimate(id);
  if (estimate.deleted_at || estimate.job) redirect(`/estimates/${id}`);
  const [listed, { templates, listed: templatePrices }, words, t, issuers] = await Promise.all([
    currentPrices(estimate.options.flatMap((o) => o.items.map((i) => i.price_item_id))),
    getTemplates(),
    getJobWords(),
    getTranslations("estimates"),
    getIssuers(),
  ]);
  const initial = estimateToInput(estimate, false, listed, estimate.street ? "field" : company.work_mode);
  const more = add === "1" && initial.options.length < 10;
  if (more) initial.options.push({ ...structuredClone(initial.options.at(-1)!), id: null, name: "" });
  return (
    <>
      <PageHeader title={t("editTitle", { number: estimate.number })} />
      {estimate.revisions.length > 0 && <p className="mb-4 rounded-xl bg-warning p-4 text-warning-foreground">{t("editSent")}</p>}
      <JobForm
        job={null}
        done={false}
        requestId={randomUUID()}
        customerName={estimate.customer}
        listed={{ ...templatePrices, ...listed }}
        people={[]}
        addressSearch={env.geoapifyKey !== null}
        assistant={env.anthropicKey !== null}
        draftKey={null}
        templates={templates}
        words={words}
        estimate={{ id, updatedAt: estimate.updated_at }}
        issuers={issuers}
        startOption={more ? initial.options.length - 1 : 0}
        initial={initial}
      />
    </>
  );
}
