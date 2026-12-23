import { randomUUID } from "node:crypto";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Plus, Receipt } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui/button";
import { centsToInput, formatCents } from "@/domain/money";
import { createInvoice, deletePayment } from "@/server/invoice-actions";
import type { JobMoney } from "@/server/invoices";
import { depositLimit } from "./license-warning";
import { PayBadge } from "./pay-badge";
import { PaymentForm } from "./payment-forms";

/** Payments of a job: on the page of the job and on the page of its invoice. */
export async function MoneyPanel({ job, money, today, canChange, showInvoice }: { job: string; money: JobMoney; today: string; canChange: boolean; showInvoice?: boolean }) {
  const t = await getTranslations("payments");
  const common = await getTranslations("common");
  const format = await getFormatter();
  const day = (iso: string) => format.dateTime(new Date(`${iso}T00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const summary = "flex min-h-11 cursor-pointer items-center gap-2 text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
  return (
    <Panel title={t("title")} action={<PayBadge status={money.status} />}>
      <div className="grid gap-4">
        {showInvoice &&
          (money.invoice ? (
            <Link href={`/invoices/${money.invoice.id}`} className={buttonClass({ variant: "outline" })}><Receipt aria-hidden />{t("invoice", { number: money.invoice.number })}</Link>
          ) : (
            canChange && (
              <form action={createInvoice}>
                <input type="hidden" name="job" value={job} />
                <SubmitButton className="w-full"><Receipt aria-hidden />{t("createInvoice")}</SubmitButton>
              </form>
            )
          ))}
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 tabular-nums">
          <dt>{t("total")}</dt><dd className="text-right">{formatCents(money.total)}</dd>
          <dt>{t("paid")}</dt><dd className="text-right">{formatCents(money.paid)}</dd>
          <dt className="font-semibold">{money.overpaid > 0 ? t("overpaid") : t("balance")}</dt>
          <dd className="text-right font-semibold">{formatCents(money.overpaid || money.balance)}</dd>
        </dl>
        {money.payments.length > 0 && (
          <ul className="divide-y border-y" aria-label={t("list")}>
            {money.payments.map((p) => (
              <li key={p.id} className="py-3">
                <div className="grid grid-cols-[1fr_auto] gap-x-4">
                  <span className="min-w-0 break-words">
                    {t(`kinds.${p.kind}`)}, {t(`methods.${p.method}`)}{p.check_number && ` №${p.check_number}`}
                    <span className="block text-sm text-muted-foreground">{[day(p.paid_on), p.note].filter(Boolean).join(", ")}</span>
                  </span>
                  <span className="tabular-nums">{p.kind === "refund" && "−"}{formatCents(p.amount_cents)}</span>
                </div>
                {canChange && (
                  <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
                    {p.refundable > 0 ? (
                      <details className="min-w-0 flex-1 open:basis-full">
                        <summary className={summary}>{t("refund")}</summary>
                        <PaymentForm job={job} requestId={randomUUID()} amount={centsToInput(p.refundable)} today={today} refund={{ of: p.id, method: p.method }} />
                      </details>
                    ) : <span />}
                    {!money.payments.some((r) => r.refund_of === p.id) && (
                      <ConfirmAction size="sm" variant="outline" label={common("delete")} title={t("deleteConfirm", { sum: formatCents(p.amount_cents) })} hint={t("deleteHint")} fields={{ id: p.id }} action={deletePayment} />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {canChange && (
          <details key={money.payments.length} name="payment">
            <summary className={summary}><Plus className="size-5" aria-hidden />{t("add")}</summary>
            <PaymentForm job={job} requestId={randomUUID()} amount={money.balance ? centsToInput(money.balance) : ""} today={today} depositLimit={await depositLimit(money.total)} />
          </details>
        )}
      </div>
    </Panel>
  );
}
