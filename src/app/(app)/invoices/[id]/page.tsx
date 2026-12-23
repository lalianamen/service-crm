import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ClipboardList, Download } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { PrintButton } from "@/components/print-button";
import { buttonClass } from "@/components/ui/button";
import { DocumentView } from "@/features/documents/document-view";
import { InvoiceForm } from "@/features/documents/issuer-form";
import { MoneyPanel } from "@/features/documents/money-panel";
import { PayBadge } from "@/features/documents/pay-badge";
import { SendPanel } from "@/features/documents/send-panel";
import { Versions } from "@/features/documents/versions";
import { env } from "@/lib/env";
import { MANAGERS, requireCompany } from "@/server/context";
import { getIssuers } from "@/server/documents";
import { voidInvoice } from "@/server/invoice-actions";
import { getInvoice, getJobMoney, todayIn } from "@/server/invoices";

export default async function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  const { company } = await requireCompany(MANAGERS);
  const { id } = await params;
  const invoice = await getInvoice(id);
  const [money, issuers, t] = await Promise.all([getJobMoney(invoice.job_id), getIssuers(), getTranslations()]);
  const open = invoice.status !== "void" && !invoice.job.deleted_at;
  // an issuer the person no longer runs still has to be shown
  const names = issuers.some((i) => i.id === invoice.issuer_id) ? issuers : [...issuers, { id: invoice.issuer_id, name: invoice.snapshot.issuer.name }];
  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={t("invoices.number", { number: invoice.number })}
          action={
            <span className="flex flex-wrap gap-2">
              <a href={`/invoices/${id}/pdf`} target="_blank" className={buttonClass()}><Download aria-hidden />{t("send.pdf")}</a>
              <PrintButton label={t("send.print")} />
            </span>
          }
        />
        <p className="mb-4 flex flex-wrap items-center gap-3">
          <PayBadge status={invoice.status === "void" ? "void" : money.status} balance={money.balance} />
          <Link href={`/jobs/${invoice.job_id}`} className="inline-flex items-center gap-1 text-primary underline underline-offset-4"><ClipboardList className="size-4" aria-hidden />{t("jobs.number", { number: invoice.job.number })}</Link>
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-[3fr_2fr] md:items-start print:block">
        <div className="min-w-0"><DocumentView snapshot={invoice.snapshot} logo={invoice.logo} /></div>
        <div className="grid gap-4 print:hidden">
          {open && (
            <Panel title={t("send.title")}>
              <SendPanel kind="invoice" id={id} email={invoice.snapshot.customer.email} phone={invoice.snapshot.customer.phone} mailOn={env.mail !== null} />
            </Panel>
          )}
          {invoice.status !== "void" && <MoneyPanel job={invoice.job_id} money={money} today={todayIn(company.timezone)} canChange={!invoice.job.deleted_at} />}
          <Versions kind="invoice" id={id} revisions={invoice.revisions} links={invoice.links} changed={invoice.changed} timezone={company.timezone} />
          {open && (
            <Panel title={t("invoices.details")}>
              <InvoiceForm key={invoice.updated_at} invoice={invoice} issuers={names} />
              <p className="mt-3 text-sm text-muted-foreground">
                {t("invoices.itemsHint")}{" "}
                <Link href={`/jobs/${invoice.job_id}/edit`} className="text-primary underline underline-offset-4">{t("invoices.editItems")}</Link>
              </p>
            </Panel>
          )}
          {open && (
            <div>
              <ConfirmAction label={t("invoices.void")} title={t("invoices.voidConfirm", { number: invoice.number })} hint={t("invoices.voidHint")} fields={{ id }} action={voidInvoice} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
