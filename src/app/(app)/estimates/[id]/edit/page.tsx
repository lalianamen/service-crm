import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { JobForm } from "@/features/jobs/job-form";
import { env } from "@/lib/env";
import { MANAGERS, requireCompany } from "@/server/context";
import { estimateToInput, getEstimate } from "@/server/estimates";
import { getJobDefaults, getJobWords } from "@/server/jobs";
import { currentPrices } from "@/server/price";
import { getTemplates } from "@/server/templates";

/** ?option= changes this option · ?copy= adds one like it · with neither adds an empty one */
export default async function EditEstimatePage({ params, searchParams }: PageProps<"/estimates/[id]/edit">) {
  const { company } = await requireCompany(MANAGERS);
  const [{ id }, { option: optionId, copy }] = await Promise.all([params, searchParams]);
  const estimate = await getEstimate(id);
  if (estimate.deleted_at || estimate.job) redirect(`/estimates/${id}`);
  const option = estimate.options.find((o) => o.id === (optionId ?? copy));
  const [{ taxRate }, listed, { templates, listed: templatePrices }, words, t] = await Promise.all([
    getJobDefaults(),
    currentPrices(option?.items.map((i) => i.price_item_id) ?? []),
    getTemplates(),
    getJobWords(),
    getTranslations("estimates"),
  ]);
  const editing = Boolean(optionId && option);
  return (
    <>
      <PageHeader title={editing ? t("editTitle", { number: estimate.number }) : t("addOption")} />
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
        estimate={{ id, optionId: editing ? option!.id : null, updatedAt: estimate.updated_at }}
        initial={estimateToInput(estimate, option, !editing, listed, estimate.street ? "field" : company.work_mode, taxRate)}
      />
    </>
  );
}
