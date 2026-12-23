import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/panel";
import { JobForm } from "@/features/jobs/job-form";
import { estimateDraftKey } from "@/features/jobs/draft";
import { readShows } from "@/domain/blocks";
import { env } from "@/lib/env";
import { emptyOption, type JobInput } from "@/schemas/job";
import { MANAGERS, requireCompany } from "@/server/context";
import { getIssuers } from "@/server/documents";
import { estimateToInput, getEstimate, VALID_DAYS } from "@/server/estimates";
import { addDays, todayIn } from "@/server/invoices";
import { getJobCustomer, getJobDefaults, getJobWords } from "@/server/jobs";
import { getLead } from "@/server/leads";
import { currentPrices } from "@/server/price";
import { getTemplates } from "@/server/templates";

/** ?customer= for this customer · ?lead= from this request · ?copy= like another estimate, with all its options */
export default async function NewEstimatePage({ searchParams }: PageProps<"/estimates/new">) {
  const { company, user } = await requireCompany(MANAGERS);
  const { customer: customerId, copy, lead: leadId } = await searchParams;
  const lead = leadId ? await getLead(leadId) : null;
  const source = typeof copy === "string" ? await getEstimate(copy) : null;
  const [{ taxRate }, customer, { templates, listed: templatePrices }, words, listed, t, issuers] = await Promise.all([
    getJobDefaults(),
    getJobCustomer(source?.customer_id ?? lead?.customer_id ?? (typeof customerId === "string" ? customerId : undefined)),
    getTemplates(),
    getJobWords(),
    currentPrices(source?.options.flatMap((o) => o.items.map((i) => i.price_item_id)) ?? []),
    getTranslations("estimates"),
    getIssuers(),
  ]);
  const chosen = customer && !customer.do_not_service ? customer : null;
  const estimate = { valid_until: addDays(todayIn(company.timezone), VALID_DAYS), message: source?.message ?? "", issuer_id: source?.issuer_id ?? company.id };
  const empty: JobInput = {
    customer_id: chosen?.id ?? null, new_customer: lead && !chosen ? { name: lead.name, phone: lead.phone, type: "homeowner" } : null, title: "", work_mode: company.work_mode,
    place: { street: lead?.address.slice(0, 300) ?? "", unit: "", city: "", state: "CA", zip: "", note: "" }, scheduled: "", completed: "", paid: "",
    note: lead?.note ?? "", source: lead?.source ?? "", job_type: "", tags: "", asset_id: null, new_asset: null, callback_of: null, lead_id: lead?.id ?? null,
    assignees: [], options: [emptyOption(taxRate)], show: readShows({}), estimate,
  };
  return (
    <>
      <PageHeader title={t("new")} />
      <JobForm
        key={`${chosen?.id}:${source?.id}:${lead?.id}`}
        job={null}
        done={false}
        requestId={randomUUID()}
        customerName={chosen?.name ?? ""}
        listed={{ ...templatePrices, ...listed }}
        people={[]}
        addressSearch={env.geoapifyKey !== null}
        assistant={env.anthropicKey !== null}
        templates={templates}
        words={words}
        draftKey={chosen || source || lead ? null : estimateDraftKey(company.id, user.id)}
        estimate={{ id: null, updatedAt: null }}
        issuers={issuers}
        initial={source ? { ...estimateToInput(source, true, listed, company.work_mode), customer_id: chosen?.id ?? null, estimate } : empty}
      />
    </>
  );
}
