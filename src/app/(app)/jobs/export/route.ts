import { getTranslations } from "next-intl/server";
import { csvResponse } from "@/lib/csv";
import { toLocalInput } from "@/lib/time";
import { jobListSchema } from "@/schemas/job";
import { MANAGERS, requireCompany } from "@/server/context";
import { exportJobs } from "@/server/jobs";

/** Everything the list shows with these filters, as a file. */
export async function GET(request: Request) {
  const { company } = await requireCompany(MANAGERS);
  const jobs = await exportJobs(jobListSchema.parse(Object.fromEntries(new URL(request.url).searchParams)));
  const t = await getTranslations();
  const time = (iso: string | null) => (iso ? toLocalInput(iso, company.timezone).replace("T", " ") : "");
  return csvResponse("jobs", [
    ["№", t("jobs.customer"), t("fields.title"), t("jobs.place"), t("fields.status"), t("jobs.created"), t("jobs.scheduled"), t("jobs.completed"),
      t("jobs.assignees"), t("jobs.type"), t("customers.source"), t("jobs.tags"), t("jobs.callback"), t("jobs.total"), t("payments.title"), t("payments.balance")],
    ...jobs.map((j) => [
      j.number, j.customer, j.title, j.address, t(`statuses.${j.status}`), time(j.created_at), time(j.scheduled_start), time(j.completed_at),
      j.assignees, j.job_type, j.source, j.tags.join(", "), t(j.callback ? "common.yes" : "common.no"), j.total_cents / 100,
      t(`payStatuses.${j.pay_status}`), j.pay_status === "not_invoiced" ? "" : j.balance_cents / 100,
    ]),
  ]);
}
