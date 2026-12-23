"use client";

import { useActionState, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { CalendarClock, ChevronDown, CircleCheckBig, HandCoins, PackageCheck, Receipt, Truck, Undo2, Wrench } from "lucide-react";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Step, StepFace, StepPlace, StepRow, stepBox } from "@/components/steps";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import type { JobStatus, WorkMode } from "@/lib/database.types";
import { cn } from "@/lib/utils";
import { jobSteps } from "@/schemas/job";
import { setJobStatus } from "@/server/job-actions";

const order: JobStatus[] = ["unscheduled", "scheduled", "on_my_way", "in_progress", "completed"];

function StepButton(props: ComponentProps<"button">) {
  const { pending } = useFormStatus();
  return <button type="submit" {...props} disabled={pending || props.disabled} className={cn(stepBox, "enabled:cursor-pointer", pending && "opacity-60")} />;
}

/** Big buttons of the steps with the time each was done. Steps may be skipped. */
export function JobSteps({ id, status, mode, times, canPlan, now, invoice }: {
  id: string;
  status: JobStatus;
  mode: WorkMode;
  /** Formatted times, null when the step was not done. */
  times: Record<"scheduled" | (typeof jobSteps)[number], string | null>;
  canPlan: boolean;
  /** Local time of the company, the latest one allowed. */
  now: string;
  /** The two steps about money; null for a technician. */
  invoice: { made: { id: string; number: number } | null; paid: boolean } | null;
}) {
  const t = useTranslations("jobs");
  const steps = useTranslations("steps");
  const [state, action] = useActionState(setJobStatus, {});
  const reached = order.indexOf(status);
  const closed = status === "completed" || status === "canceled";
  const name = (step: (typeof jobSteps)[number]) => t(`step_${step === "on_my_way" && mode === "shop" ? "received" : step}`);
  const next = jobSteps.find((step) => order.indexOf(step) > reached);
  const icons = { on_my_way: mode === "shop" ? PackageCheck : Truck, in_progress: Wrench, completed: CircleCheckBig };
  const done = status === "completed";
  return (
    <div className="grid gap-3">
      <StepRow label={t("steps")}>
        {canPlan && (
          <Step icon={CalendarClock} name={t("visit")} note={times.scheduled ?? undefined} state={times.scheduled || reached > 1 ? "done" : closed ? "todo" : "next"} href={closed ? undefined : `/jobs/${id}/edit`} />
        )}
        {jobSteps.map((step) => {
          const past = order.indexOf(step) <= reached;
          return (
            <StepPlace key={step}>
              <form action={action}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="step" value={step} />
                <StepButton disabled={closed || past}>
                  <StepFace icon={icons[step]} name={name(step)} note={times[step] ?? undefined} state={past && status !== "canceled" ? "done" : step === next && !closed ? "next" : "todo"} />
                </StepButton>
              </form>
            </StepPlace>
          );
        })}
        {invoice && (
          <>
            <Step icon={Receipt} name={steps("invoice")} note={invoice.made ? `№${invoice.made.number}` : undefined} state={invoice.made ? "done" : done ? "next" : "todo"} href={invoice.made ? `/invoices/${invoice.made.id}` : "#money"} />
            <Step icon={HandCoins} name={steps(invoice.paid ? "paid" : "pay")} state={invoice.paid ? "done" : invoice.made ? "next" : "todo"} href="#money" />
          </>
        )}
      </StepRow>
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
