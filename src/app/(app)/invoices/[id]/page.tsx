import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Download, Pencil } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { PrintButton } from "@/components/print-button";
import { buttonClass } from "@/components/ui/button";
import { active } from "@/domain/blocks";
import { DocumentView } from "@/features/documents/document-view";
import { InvoiceForm } from "@/features/documents/invoice-form";
import { IssuerSelect } from "@/features/documents/issuer-select";
import { MoneyPanel } from "@/features/documents/money-panel";
import { PayBadge } from "@/features/documents/pay-badge";
import { SendPanel } from "@/features/documents/send-panel";
import { ShowPanel } from "@/features/documents/show-panel";
import { Stages } from "@/features/documents/stages";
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
              {open && <Link href={`/jobs/${invoice.job_id}/edit?from=${id}`} className={buttonClass({ variant: "outline" })}><Pencil aria-hidden />{t("common.edit")}</Link>}
              <a href={`/invoices/${id}/pdf`} target="_blank" className={buttonClass()}><Download aria-hidden />{t("send.pdf")}</a>
              <PrintButton label={t("send.print")} />
            </span>
          }
        />
        <Stages at="invoice" estimate={invoice.job.estimate} job={invoice.job} invoice={invoice} />
        <p className="mb-4 flex flex-wrap items-center gap-3">
          <PayBadge status={invoice.status === "void" ? "void" : money.status} balance={money.balance} />
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-[3fr_2fr] md:items-start print:block">
        <div className="min-w-0"><DocumentView snapshot={invoice.snapshot} logo={invoice.logo} /></div>
        <div className="grid gap-4 print:hidden">
          {open && <IssuerSelect of="invoices" id={id} issuer={invoice.issuer_id} issuers={names} canAdd={company.role === "owner"} />}
          {open && <ShowPanel of="jobs" id={invoice.job_id} shows={invoice.job.block_show} kinds={active(invoice.job.items, invoice.job.blocks_off).map((i) => i.kind)} snapshot={invoice.snapshot} />}
          {open && (
            <Panel title={t("send.title")}>
              <SendPanel kind="invoice" id={id} email={invoice.snapshot.customer.email} phone={invoice.snapshot.customer.phone} mailOn={env.mail !== null} />
            </Panel>
          )}
          {invoice.status !== "void" && <MoneyPanel job={invoice.job_id} money={money} today={todayIn(company.timezone)} canChange={!invoice.job.deleted_at} />}
          <Versions kind="invoice" id={id} revisions={invoice.revisions} links={invoice.links} changed={invoice.changed} timezone={company.timezone} />
          {open && (
            <Panel title={t("invoices.details")}>
              <InvoiceForm key={invoice.updated_at} invoice={invoice} />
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
