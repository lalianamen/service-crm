import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Check, ClipboardList, Copy, Download, Pencil, Plus, Receipt } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { RecordLayout } from "@/components/record-layout";
import { PrintButton } from "@/components/print-button";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui/button";
import { active } from "@/domain/blocks";
import { formatCents } from "@/domain/money";
import { HistoryList } from "@/features/customers/history-list";
import { CustomerCard } from "@/features/documents/customer-card";
import { DocumentView } from "@/features/documents/document-view";
import { EstimateBadge } from "@/features/documents/estimate-badge";
import { IssuerSelect } from "@/features/documents/issuer-select";
import { LicenseWarning } from "@/features/documents/license-warning";
import { SendPanel } from "@/features/documents/send-panel";
import { ShowPanel } from "@/features/documents/show-panel";
import { EstimateSteps } from "@/features/documents/stages";
import { Versions } from "@/features/documents/versions";
import { cn } from "@/lib/utils";
import { env } from "@/lib/env";
import { MANAGERS, requireCompany } from "@/server/context";
import { getContacts, getHistory } from "@/server/customers";
import { getIssuers } from "@/server/documents";
import { chooseOption, noteAnswer, setEstimateDeleted } from "@/server/estimate-actions";
import { getEstimate } from "@/server/estimates";
import { getJobMoney, todayIn } from "@/server/invoices";

const HISTORY_LIMIT = 100;

export default async function EstimatePage({ params }: PageProps<"/estimates/[id]">) {
  const { company } = await requireCompany(MANAGERS);
  const { id } = await params;
  const e = await getEstimate(id);
  const [issuers, contacts, history, t, format] = await Promise.all([getIssuers(), getContacts(e.customer_id), getHistory({ type: "estimate", id }, HISTORY_LIMIT), getTranslations(), getFormatter()]);
  const names = issuers.some((i) => i.id === e.issuer_id) ? issuers : [...issuers, { id: e.issuer_id, name: e.snapshot.issuer.name }];
  const money = e.job && (await getJobMoney(e.job.id));
  const won = e.outcome === "won";
  const sums = e.options.map((o) => o.total_cents);
  const [low, high] = [Math.min(...sums), Math.max(...sums)];
  const canEdit = !e.deleted_at && !e.job;
  const expired = e.outcome === "open" && e.valid_until < todayIn(company.timezone);
  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={t("estimates.number", { number: e.number })}
          action={
            <span className="flex flex-wrap gap-2">
              {canEdit && <Link href={`/estimates/${id}/edit`} className={buttonClass({ variant: "outline" })}><Pencil aria-hidden />{t("common.edit")}</Link>}
              <a href={`/estimates/${id}/pdf`} target="_blank" className={buttonClass()}><Download aria-hidden />{t("send.pdf")}</a>
              <PrintButton label={t("send.print")} />
            </span>
          }
        />
      </div>
      <RecordLayout
        steps={<EstimateSteps number={e.number} sent={e.revisions.length > 0} outcome={e.outcome} job={e.job} invoice={money?.invoice ?? null} open={canEdit} />}
        side={
          <>
            <CustomerCard name={e.customer} href={`/customers/${e.customer_id}`} {...contacts} place={{ ...e, note: e.address_note }} map={env.geoapifyKey !== null} />
            {e.note && <Panel title={t("jobs.note")}><p className="break-words whitespace-pre-line">{e.note}</p></Panel>}
          </>
        }
        main={
          <>
            <div className="grid gap-4 print:hidden">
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
              <section className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-[1fr_16rem] md:p-5">
                <div className="min-w-0">
                  {e.title && <p className="text-xl font-semibold break-words">{e.title}</p>}
                  <p className="text-lg font-semibold tabular-nums">{low === high ? formatCents(low) : `${formatCents(low)} – ${formatCents(high)}`}</p>
                  <p className="text-sm text-muted-foreground">{t("estimates.validUntil")}: {format.dateTime(new Date(`${e.valid_until}T00:00Z`), { dateStyle: "medium", timeZone: "UTC" })}</p>
                </div>
                {!e.deleted_at && <IssuerSelect of="estimates" id={id} issuer={e.issuer_id} issuers={names} canAdd={company.role === "owner"} />}
              </section>
          {e.outcome !== "lost" && <LicenseWarning total={Math.max(...e.options.map((o) => o.total_cents))} license={e.snapshot.issuer.license} />}
          <Panel id="options" title={t("estimates.options")}>
            <ul className="divide-y">
              {e.options.map((o, n) => (
                <li key={o.id} className="grid gap-3 py-3 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 font-semibold break-words">{o.name || `Option ${n + 1}`}</span>
                    <EstimateBadge status={o.status} />
                    <span className="ml-auto font-semibold tabular-nums">{formatCents(o.total_cents)}</span>
                  </div>
                  {o.answered_at && (
                    <p className="text-sm text-muted-foreground">
                      {t(o.answered_by === "customer" ? "estimates.byCustomer" : "estimates.byUser", { name: o.answered_name })}, {format.dateTime(new Date(o.answered_at), { dateStyle: "medium", timeStyle: "short", timeZone: company.timezone })}
                    </p>
                  )}
                  {canEdit && (won ? o.status === "approved" : true) && (
                    <details className="group" open={o.status === "approved"}>
                      <summary className={cn(buttonClass({ variant: o.status === "approved" ? "secondary" : "outline" }), "w-full cursor-pointer")}><Check aria-hidden />{t(o.status === "approved" ? "blocks.chosen" : "blocks.choose")}</summary>
                      <form action={chooseOption} className="mt-3 grid gap-2">
                        <input type="hidden" name="id" value={id} />
                        <input type="hidden" name="option" value={o.id} />
                        <SubmitButton size="lg" name="then" value="job"><ClipboardList aria-hidden />{t("blocks.toJob")}</SubmitButton>
                        <SubmitButton size="lg" variant="outline" name="then" value="invoice"><Receipt aria-hidden />{t("blocks.toInvoice")}</SubmitButton>
                        {e.options.length > 1 && <p className="text-sm text-muted-foreground">{t("blocks.chooseHint")}</p>}
                      </form>
                      {o.status !== "approved" && (
                        <div className="mt-2 grid"><ConfirmAction variant="outline" label={t("estimates.markApproved")} title={t("estimates.approveConfirm")} hint={t("estimates.approveHint")} fields={{ id, option: o.id }} action={noteAnswer} /></div>
                      )}
                    </details>
                  )}
                </li>
              ))}
            </ul>
            {canEdit && (
              <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                {e.options.length < 10 && <Link href={`/estimates/${id}/edit?add=1`} className={buttonClass({ variant: "outline" })}><Plus aria-hidden />{t("estimates.addOption")}</Link>}
                {e.outcome === "open" && <ConfirmAction variant="outline" label={t("estimates.markLost")} title={t("estimates.lostConfirm")} hint={t("estimates.approveHint")} fields={{ id, option: "" }} action={noteAnswer} />}
              </div>
            )}
          </Panel>
            </div>
            <DocumentView snapshot={e.snapshot} logo={e.logo} />
          </>
        }
        more={
          <>
          {!e.deleted_at && !e.job && (
            <Panel id="send" title={t("send.title")}>
              <SendPanel kind="estimate" id={id} email={e.snapshot.customer.email} phone={e.snapshot.customer.phone} mailOn={env.mail !== null} />
            </Panel>
          )}
          {canEdit && <ShowPanel of="estimates" id={id} shows={e.block_show} kinds={e.options.flatMap((o) => active(o.items, o.blocks_off).map((i) => i.kind))} snapshot={e.snapshot} />}
          <Versions kind="estimate" id={id} revisions={e.revisions} links={e.links} changed={e.changed} timezone={company.timezone} />
          <Panel title={t("customers.history")}><HistoryList events={history} timezone={company.timezone} limit={HISTORY_LIMIT} /></Panel>
          <div className="flex flex-wrap gap-3">
            <Link href={`/estimates/new?copy=${id}`} className={buttonClass({ variant: "outline" })}><Copy aria-hidden />{t("estimates.copy")}</Link>
            {!e.deleted_at && <ConfirmAction label={t("common.delete")} title={t("estimates.deleteConfirm", { number: e.number })} hint={t("jobs.deleteHint")} fields={{ id, deleted: "true" }} action={setEstimateDeleted} />}
          </div>
          </>
        }
      />
    </>
  );
}
