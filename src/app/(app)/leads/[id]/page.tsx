import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader, Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { formatPhone, phoneHref } from "@/lib/phone";
import { MANAGERS, requireCompany } from "@/server/context";
import { setLeadStatus } from "@/server/lead-actions";
import { getLead } from "@/server/leads";

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const { company } = await requireCompany(MANAGERS);
  const lead = await getLead((await params).id);
  const [t, format] = await Promise.all([getTranslations(), getFormatter()]);
  const link = "underline underline-offset-4";
  return (
    <>
      <PageHeader title={lead.name || formatPhone(lead.phone) || lead.email} action={<Badge variant="outline">{t(`leads.statuses.${lead.status as "open"}`)}</Badge>} />
      <div className="grid gap-4">
        <Panel>
          <dl className="grid gap-3">
            {lead.note && <div><dt className="text-sm text-muted-foreground">{t("leads.note")}</dt><dd className="break-words whitespace-pre-line">{lead.note}</dd></div>}
            {lead.phone && <div><dt className="text-sm text-muted-foreground">{t("customerForm.phone")}</dt><dd><a href={phoneHref("tel", lead.phone)} className={`inline-flex min-h-11 items-center ${link}`}>{formatPhone(lead.phone)}</a></dd></div>}
            {lead.email && <div><dt className="text-sm text-muted-foreground">{t("customerForm.email")}</dt><dd><a href={`mailto:${lead.email}`} className={`break-all ${link}`}>{lead.email}</a></dd></div>}
            {lead.address && <div><dt className="text-sm text-muted-foreground">{t("leads.address")}</dt><dd className="break-words">{lead.address}</dd></div>}
            {lead.customer_id && <div><dt className="text-sm text-muted-foreground">{t("leads.known")}</dt><dd><Link href={`/customers/${lead.customer_id}`} className={link}>{lead.customer}</Link></dd></div>}
            {lead.source && <div><dt className="text-sm text-muted-foreground">{t("customers.source")}</dt><dd>{lead.source}</dd></div>}
            <div><dt className="text-sm text-muted-foreground">{t("leads.received")}</dt><dd>{format.dateTime(new Date(lead.created_at), { dateStyle: "long", timeStyle: "short", timeZone: company.timezone })}</dd></div>
          </dl>
        </Panel>
        {lead.do_not_service && <p className="rounded-xl bg-destructive/10 p-4 text-destructive">{t("errors.do_not_service")}</p>}
        {lead.job_id && <Link href={`/jobs/${lead.job_id}`} className={buttonClass({ variant: "outline", size: "lg" })}>{t("leads.openJob", { number: lead.job_number! })}</Link>}
        {lead.estimate_id && <Link href={`/estimates/${lead.estimate_id}`} className={buttonClass({ variant: "outline", size: "lg" })}>{t("leads.openEstimate", { number: lead.estimate_number! })}</Link>}
        {lead.status !== "converted" && (
          <div className="flex flex-wrap gap-3">
            {lead.status === "open" && (
              <>
                <Link href={`/jobs/new?lead=${lead.id}`} className={buttonClass({ size: "lg" })}>{t("leads.makeJob")}</Link>
                <Link href={`/estimates/new?lead=${lead.id}`} className={buttonClass({ variant: "outline", size: "lg" })}>{t("leads.makeEstimate")}</Link>
              </>
            )}
            <form action={setLeadStatus}>
              <input type="hidden" name="id" value={lead.id} />
              <input type="hidden" name="status" value={lead.status === "open" ? "lost" : "open"} />
              <SubmitButton variant="outline" size="lg">{t(lead.status === "open" ? "leads.lose" : "leads.reopen")}</SubmitButton>
            </form>
          </div>
        )}
      </div>
    </>
  );
}
