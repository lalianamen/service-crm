import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/domain/money";
import type { JobRow } from "@/server/jobs";
import { PayBadge } from "@/features/documents/pay-badge";
import { StatusBadge } from "./status-badge";

type Row = Pick<JobRow, "id" | "number" | "title" | "status" | "customer" | "address" | "scheduled_start" | "completed_at"> &
  Partial<Pick<JobRow, "total_cents" | "assignees" | "created_at" | "callback" | "tags" | "pay_status" | "balance_cents">>;

export async function JobList({ jobs, timezone, showCustomer = true }: { jobs: Row[]; timezone: string; showCustomer?: boolean }) {
  const t = await getTranslations("jobs");
  const format = await getFormatter();
  const date = (job: Row) => {
    const at = job.completed_at ?? job.scheduled_start ?? job.created_at;
    const time = !job.completed_at && job.scheduled_start ? ({ timeStyle: "short" } as const) : {};
    return at ? format.dateTime(new Date(at), { dateStyle: "medium", ...time, timeZone: timezone }) : "";
  };
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {jobs.map((job) => (
        <li key={job.id}>
          <Link
            href={`/jobs/${job.id}`}
            className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 md:grid-cols-[2fr_2fr_9rem_7rem] md:items-center"
          >
            <span className="min-w-0">
              <span className="block font-semibold break-words">{showCustomer ? job.customer : job.title || t("number", { number: job.number })}</span>
              <span className="block text-sm break-words text-muted-foreground">
                {showCustomer ? [`№${job.number}`, job.title, ...(job.tags ?? [])].filter(Boolean).join(", ") : `№${job.number}`}
              </span>
            </span>
            <span className="col-span-2 row-start-2 min-w-0 text-sm text-muted-foreground md:col-span-1 md:row-start-auto">
              {job.address && <span className="block break-words">{job.address}</span>}
              <span className="block">{[date(job), job.assignees].filter(Boolean).join(", ")}</span>
            </span>
            <span className="flex flex-wrap justify-end gap-1 md:justify-start">
              <StatusBadge status={job.status} />
              {job.pay_status && (job.pay_status !== "not_invoiced" || job.status === "completed") && (job.total_cents ?? 0) > 0 && <PayBadge status={job.pay_status} balance={job.balance_cents} />}
              {job.callback && <Badge variant="outline">{t("callbackShort")}</Badge>}
            </span>
            {job.total_cents !== undefined && (
              <span className="col-start-2 row-start-3 text-right font-semibold tabular-nums md:col-start-auto md:row-start-auto">{formatCents(job.total_cents)}</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
