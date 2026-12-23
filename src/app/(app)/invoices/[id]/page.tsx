import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Download, Pencil } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { RecordLayout } from "@/components/record-layout";
import { PrintButton } from "@/components/print-button";
import { buttonClass } from "@/components/ui/button";
import { active } from "@/domain/blocks";
import { CustomerCard } from "@/features/documents/customer-card";
import { DocumentView } from "@/features/documents/document-view";
import { InvoiceForm } from "@/features/documents/invoice-form";
import { IssuerSelect } from "@/features/documents/issuer-select";
import { MoneyPanel } from "@/features/documents/money-panel";
import { PayBadge } from "@/features/documents/pay-badge";
import { SendPanel } from "@/features/documents/send-panel";
import { ShowPanel } from "@/features/documents/show-panel";
import { InvoiceSteps } from "@/features/documents/stages";
import { Versions } from "@/features/documents/versions";
import { env } from "@/lib/env";
import { MANAGERS, requireCompany } from "@/server/context";
import { getContacts } from "@/server/customers";
import { getIssuers } from "@/server/documents";
import { voidInvoice } from "@/server/invoice-actions";
import { getInvoice, getJobMoney, todayIn } from "@/server/invoices";

export default async function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  const { company } = await requireCompany(MANAGERS);
  const { id } = await params;
  const invoice = await getInvoice(id);
  const [money, issuers, contacts, t] = await Promise.all([getJobMoney(invoice.job_id), getIssuers(), getContacts(invoice.job.customer_id), getTranslations()]);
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
      </div>
      <RecordLayout
        steps={<InvoiceSteps estimate={invoice.job.estimate} job={invoice.job} number={invoice.number} sent={invoice.revisions.length > 0} paid={money.status === "paid"} open={open} />}
        side={
          <CustomerCard
            name={invoice.job.customer.name}
            href={`/customers/${invoice.job.customer_id}`}
            {...contacts}
            place={invoice.job.work_mode === "field" ? { ...invoice.job, note: invoice.job.address_note } : null}
            map={env.geoapifyKey !== null}
          />
        }
        main={
          <>
            <div className="grid gap-4 print:hidden">
              <section className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-[1fr_16rem] md:p-5">
                <div className="grid content-start justify-items-start gap-2">
                  {invoice.job.title && <p className="text-xl font-semibold break-words">{invoice.job.title}</p>}
                  <PayBadge status={invoice.status === "void" ? "void" : money.status} balance={money.balance} />
                </div>
                {open && <IssuerSelect of="invoices" id={id} issuer={invoice.issuer_id} issuers={names} canAdd={company.role === "owner"} />}
              </section>
              {invoice.status !== "void" && <MoneyPanel job={invoice.job_id} money={money} today={todayIn(company.timezone)} canChange={!invoice.job.deleted_at} />}
            </div>
            <DocumentView snapshot={invoice.snapshot} logo={invoice.logo} />
          </>
        }
        more={
          <>
          {open && (
            <Panel id="send" title={t("send.title")}>
              <SendPanel kind="invoice" id={id} email={invoice.snapshot.customer.email} phone={invoice.snapshot.customer.phone} mailOn={env.mail !== null} />
            </Panel>
          )}
          {open && <ShowPanel of="jobs" id={invoice.job_id} shows={invoice.job.block_show} kinds={active(invoice.job.items, invoice.job.blocks_off).map((i) => i.kind)} snapshot={invoice.snapshot} />}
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
          </>
        }
      />
    </>
  );
}
