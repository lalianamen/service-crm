import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ClipboardList, Copy, Download, Pencil, Plus } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { PrintButton } from "@/components/print-button";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui/button";
import { formatCents } from "@/domain/money";
import { HistoryList } from "@/features/customers/history-list";
import { DocumentView } from "@/features/documents/document-view";
import { EstimateBadge } from "@/features/documents/estimate-badge";
import { EstimateIssuerForm } from "@/features/documents/issuer-form";
import { LicenseWarning } from "@/features/documents/license-warning";
import { SendPanel } from "@/features/documents/send-panel";
import { Versions } from "@/features/documents/versions";
import { env } from "@/lib/env";
import { MANAGERS, requireCompany } from "@/server/context";
import { getHistory } from "@/server/customers";
import { getIssuers } from "@/server/documents";
import { createJobFromEstimate, deleteOption, noteAnswer, setEstimateDeleted } from "@/server/estimate-actions";
import { getEstimate } from "@/server/estimates";
import { todayIn } from "@/server/invoices";

const HISTORY_LIMIT = 100;

export default async function EstimatePage({ params }: PageProps<"/estimates/[id]">) {
  const { company } = await requireCompany(MANAGERS);
  const { id } = await params;
  const e = await getEstimate(id);
  const [issuers, history, t, format] = await Promise.all([getIssuers(), getHistory({ type: "estimate", id }, HISTORY_LIMIT), getTranslations(), getFormatter()]);
  const names = issuers.some((i) => i.id === e.issuer_id) ? issuers : [...issuers, { id: e.issuer_id, name: e.snapshot.issuer.name }];
  const canEdit = !e.deleted_at && !e.job;
  const expired = e.outcome === "open" && e.valid_until < todayIn(company.timezone);
  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={t("estimates.number", { number: e.number })}
          action={
            <span className="flex flex-wrap gap-2">
              <a href={`/estimates/${id}/pdf`} target="_blank" className={buttonClass()}><Download aria-hidden />{t("send.pdf")}</a>
              <PrintButton label={t("send.print")} />
            </span>
          }
        />
        <p className="mb-4 flex flex-wrap items-center gap-3">
          <Link href={`/customers/${e.customer_id}`} className="font-semibold break-words text-primary underline underline-offset-4">{e.customer}</Link>
          {e.job && <Link href={`/jobs/${e.job.id}`} className={buttonClass({ variant: "outline", size: "sm" })}><ClipboardList aria-hidden />{t("jobs.number", { number: e.job.number })}</Link>}
        </p>
        {e.deleted_at && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning p-4 text-warning-foreground">
            <p className="font-semibold">{t("estimates.deleted")}</p>
            <form action={setEstimateDeleted}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="deleted" value="false" />
              <SubmitButton variant="outline" className="text-foreground">{t("common.restore")}</SubmitButton>
            </form>
          </div>
        )}
        {expired && !e.deleted_at && <p className="mb-4 rounded-xl bg-warning p-4 text-warning-foreground">{t("estimates.expired")}</p>}
      </div>
      <div className="grid gap-4 md:grid-cols-[3fr_2fr] md:items-start print:block">
        <div className="min-w-0"><DocumentView snapshot={e.snapshot} logo={e.logo} /></div>
        <div className="grid gap-4 print:hidden">
          {e.outcome !== "lost" && <LicenseWarning total={Math.max(...e.options.map((o) => o.total_cents))} />}
          <Panel title={t("estimates.options")}>
            <ul className="divide-y">
              {e.options.map((o, n) => (
                <li key={o.id} className="grid gap-3 py-3 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 font-semibold break-words">{o.name || t("estimates.option", { number: n + 1 })}</span>
                    <EstimateBadge status={o.status} />
                    <span className="ml-auto font-semibold tabular-nums">{formatCents(o.total_cents)}</span>
                  </div>
                  {o.answered_at && (
                    <p className="text-sm text-muted-foreground">
                      {t(o.answered_by === "customer" ? "estimates.byCustomer" : "estimates.byUser", { name: o.answered_name })}, {format.dateTime(new Date(o.answered_at), { dateStyle: "medium", timeStyle: "short", timeZone: company.timezone })}
                    </p>
                  )}
                  {o.status === "approved" && !e.job && !e.deleted_at && (
                    <form action={createJobFromEstimate}>
                      <input type="hidden" name="id" value={id} />
                      <input type="hidden" name="option" value={o.id} />
                      <SubmitButton size="lg" className="w-full"><ClipboardList aria-hidden />{t("estimates.createJob")}</SubmitButton>
                    </form>
                  )}
                  {canEdit && (
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/estimates/${id}/edit?option=${o.id}`} className={buttonClass({ variant: "outline", size: "sm" })}><Pencil aria-hidden />{t("common.edit")}</Link>
                      <Link href={`/estimates/${id}/edit?copy=${o.id}`} className={buttonClass({ variant: "outline", size: "sm" })}><Copy aria-hidden />{t("estimates.copyOption")}</Link>
                      {o.status !== "approved" && (
                        <ConfirmAction size="sm" variant="outline" label={t("estimates.markApproved")} title={t("estimates.approveConfirm")} hint={t("estimates.approveHint")} fields={{ id, option: o.id }} action={noteAnswer} />
                      )}
                      {e.options.length > 1 && (
                        <ConfirmAction size="sm" variant="outline" label={t("common.delete")} title={t("estimates.deleteOption")} hint={t("estimates.deleteOptionHint")} fields={{ id: o.id, estimate: id }} action={deleteOption} />
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {canEdit && (
              <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                <Link href={`/estimates/${id}/edit`} className={buttonClass({ variant: "outline" })}><Plus aria-hidden />{t("estimates.addOption")}</Link>
                {e.outcome === "open" && <ConfirmAction variant="outline" label={t("estimates.markLost")} title={t("estimates.lostConfirm")} hint={t("estimates.approveHint")} fields={{ id, option: "" }} action={noteAnswer} />}
              </div>
            )}
          </Panel>
          {!e.deleted_at && !e.job && (
            <Panel title={t("send.title")}>
              <SendPanel kind="estimate" id={id} email={e.snapshot.customer.email} phone={e.snapshot.customer.phone} mailOn={env.mail !== null} />
            </Panel>
          )}
          <Versions kind="estimate" id={id} revisions={e.revisions} links={e.links} changed={e.changed} timezone={company.timezone} />
          {e.note && <Panel title={t("jobs.note")}><p className="break-words whitespace-pre-line">{e.note}</p></Panel>}
          {canEdit && names.length > 1 && (
            <Panel title={t("invoices.details")}>
              <EstimateIssuerForm key={e.issuer_id} id={id} issuer={e.issuer_id} issuers={names} locked={e.revisions.length > 0} />
            </Panel>
          )}
          <Panel title={t("customers.history")}><HistoryList events={history} timezone={company.timezone} limit={HISTORY_LIMIT} /></Panel>
          <div className="flex flex-wrap gap-3">
            <Link href={`/estimates/new?copy=${id}`} className={buttonClass({ variant: "outline" })}><Copy aria-hidden />{t("estimates.copy")}</Link>
            {!e.deleted_at && <ConfirmAction label={t("common.delete")} title={t("estimates.deleteConfirm", { number: e.number })} hint={t("jobs.deleteHint")} fields={{ id, deleted: "true" }} action={setEstimateDeleted} />}
          </div>
        </div>
      </div>
    </>
  );
}
