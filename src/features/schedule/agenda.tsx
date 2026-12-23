import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/features/jobs/status-badge";
import type { Visit } from "@/server/schedule";
import { shift } from "@/domain/schedule";
import { PlanButton } from "./plan-button";

/** Visits of one day, one under another. */
export function Agenda({ visits, clashes, canPlan = false }: { visits: Visit[]; clashes?: Set<string>; canPlan?: boolean }) {
  const t = useTranslations("schedule");
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {visits.map((v) => (
        <li key={v.id} className="flex flex-wrap items-center gap-x-3 px-4 py-2">
          <Link href={`/jobs/${v.id}`} className="grid min-h-12 min-w-0 flex-1 grid-cols-[4rem_1fr] items-start gap-3 rounded-lg py-1 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className="font-semibold tabular-nums">
              {v.start.slice(11)}
              {v.planned && <span className="block text-sm font-normal text-muted-foreground">{shift(v.start, v.minutes).slice(11)}</span>}
            </span>
            <span className="min-w-0">
              <span className="block font-semibold break-words">{v.customer}</span>
              <span className="block text-sm break-words text-muted-foreground">{[`№${v.number}`, v.title].filter(Boolean).join(", ")}</span>
              {v.address && <span className="block text-sm break-words text-muted-foreground">{v.address}</span>}
              {v.names && <span className="block text-sm break-words text-muted-foreground">{v.names}</span>}
              <span className="mt-1 flex flex-wrap gap-1">
                <StatusBadge status={v.status} />
                {clashes?.has(v.id) && <Badge className="bg-warning text-warning-foreground">{t("clashShort")}</Badge>}
              </span>
            </span>
          </Link>
          {canPlan && v.planned && v.status !== "completed" && <PlanButton id={v.id} name={v.customer} start={v.start} minutes={v.minutes} />}
        </li>
      ))}
    </ul>
  );
}
