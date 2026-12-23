import { getTranslations } from "next-intl/server";
import { ClipboardList, FileText, HandCoins, Receipt, Send, ThumbsUp } from "lucide-react";
import { Step, StepRow, type StepState } from "@/components/steps";

type Made = { id: string; number: number } | null;
const box = "rounded-xl border bg-card p-3 md:p-4";

/** From an estimate to the invoice: what is done, and where to press next. */
export async function EstimateSteps({ number, sent, outcome, job, invoice, open }: {
  number: number;
  sent: boolean;
  outcome: "open" | "won" | "lost";
  job: Made;
  invoice: Made;
  /** It can still be sent and answered. */
  open: boolean;
}) {
  const t = await getTranslations("steps");
  const won = outcome === "won";
  const state = (done: boolean, next: boolean): StepState => (done ? "done" : next && open ? "next" : "todo");
  return (
    <div className={box}>
      <StepRow label={t("label")}>
        <Step icon={FileText} name={t("estimate")} note={`№${number}`} state="done" current />
        <Step icon={Send} name={t(sent ? "sent" : "send")} state={state(sent, !sent && !won)} href={open ? "#send" : undefined} />
        <Step icon={ThumbsUp} name={t("agreed")} note={outcome === "lost" ? t("refused") : undefined} state={state(won, sent && outcome === "open")} href={open ? "#options" : undefined} />
        <Step icon={ClipboardList} name={t("job")} note={job ? `№${job.number}` : undefined} state={state(Boolean(job), won)} href={job ? `/jobs/${job.id}` : open ? "#options" : undefined} />
        <Step icon={Receipt} name={t("invoice")} note={invoice ? `№${invoice.number}` : undefined} state={state(Boolean(invoice), false)} href={invoice ? `/invoices/${invoice.id}` : undefined} />
      </StepRow>
    </div>
  );
}

export async function InvoiceSteps({ estimate, job, number, sent, paid, open }: { estimate: Made; job: { id: string; number: number }; number: number; sent: boolean; paid: boolean; open: boolean }) {
  const t = await getTranslations("steps");
  return (
    <div className={box}>
      <StepRow label={t("label")}>
        {estimate && <Step icon={FileText} name={t("estimate")} note={`№${estimate.number}`} state="done" href={`/estimates/${estimate.id}`} />}
        <Step icon={ClipboardList} name={t("job")} note={`№${job.number}`} state="done" href={`/jobs/${job.id}`} />
        <Step icon={Receipt} name={t("invoice")} note={`№${number}`} state="done" current />
        <Step icon={Send} name={t(sent ? "sent" : "send")} state={sent ? "done" : open ? "next" : "todo"} href={open ? "#send" : undefined} />
        <Step icon={HandCoins} name={t(paid ? "paid" : "pay")} state={paid ? "done" : open && sent ? "next" : "todo"} href={open ? "#money" : undefined} />
      </StepRow>
    </div>
  );
}
