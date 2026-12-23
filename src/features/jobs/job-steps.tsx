"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, Undo2 } from "lucide-react";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { JobStatus, WorkMode } from "@/lib/database.types";
import { cn } from "@/lib/utils";
import { jobSteps } from "@/schemas/job";
import { setJobStatus } from "@/server/job-actions";

const order: JobStatus[] = ["unscheduled", "scheduled", "on_my_way", "in_progress", "completed"];

/** Big buttons of the steps with the time each was done. Steps may be skipped. */
export function JobSteps({ id, status, mode, times, canPlan, now }: {
  id: string;
  status: JobStatus;
  mode: WorkMode;
  /** Formatted times, null when the step was not done. */
  times: Record<"scheduled" | (typeof jobSteps)[number], string | null>;
  canPlan: boolean;
  /** Local time of the company, the latest one allowed. */
  now: string;
}) {
  const t = useTranslations("jobs");
  const [state, action] = useActionState(setJobStatus, {});
  const reached = order.indexOf(status);
  const closed = status === "completed" || status === "canceled";
  const name = (step: (typeof jobSteps)[number]) => t(`step_${step === "on_my_way" && mode === "shop" ? "received" : step}`);
  const next = jobSteps.find((step) => order.indexOf(step) > reached);
  const tile = "h-auto min-h-16 w-full flex-col gap-0.5 px-1 whitespace-normal";
  const time = (value: string | null) => value && <span className="text-xs font-normal opacity-90">{value}</span>;
  return (
    <div className="grid gap-3">
      <div className={cn("grid grid-cols-3 gap-2", canPlan && "grid-cols-2 sm:grid-cols-4")}>
        {canPlan && (
          <Link href={`/jobs/${id}/edit`} aria-disabled={closed} className={buttonClass({ variant: "outline", className: cn(tile, closed && "pointer-events-none opacity-50") })}>
            {t("step_schedule")}
            {time(times.scheduled)}
          </Link>
        )}
        {jobSteps.map((step) => (
          <form key={step} action={action}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="step" value={step} />
            <SubmitButton variant={step === next && !closed ? "default" : "outline"} className={tile} disabled={closed || order.indexOf(step) <= reached}>
              {name(step)}
              {time(times[step])}
            </SubmitButton>
          </form>
        ))}
      </div>
      <FormMessage state={state} />
      {!closed && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
            {t("earlier")}
          </summary>
          <form action={action} className="grid gap-3 pt-1 sm:grid-cols-[1fr_auto] sm:items-end">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="step" value="completed" />
            <Field id="at" label={t("completed")}>
              <Input id="at" name="at" type="datetime-local" defaultValue={now} max={now} required />
            </Field>
            <SubmitButton>{t("step_completed")}</SubmitButton>
          </form>
        </details>
      )}
      {(reached > 1 || (status === "canceled" && canPlan)) && (
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="step" value="back" />
          <SubmitButton variant="ghost">
            <Undo2 aria-hidden />
            {t("undo")}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
