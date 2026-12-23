import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Mail, MapPin, MessageSquare, Pencil, Phone, Plus } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { JobList } from "@/features/jobs/job-list";
import { HistoryList } from "@/features/customers/history-list";
import { formatPhone, phoneHref } from "@/lib/phone";
import { setCustomerDeleted } from "@/server/customer-actions";
import { requireCompany } from "@/server/context";
import { getCustomer, getHistory } from "@/server/customers";
import { listJobs } from "@/server/jobs";

const HISTORY_LIMIT = 50;

export default async function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  const customer = await getCustomer(id);
  const [{ company }, history, jobs, t, format] = await Promise.all([
    requireCompany(),
    getHistory({ type: "customer", id: customer.id }, HISTORY_LIMIT),
    listJobs({ customerId: customer.id }),
    getTranslations(),
    getFormatter(),
  ]);
  const contacts = customer.customer_contacts.toSorted((a, b) => Number(b.is_primary) - Number(a.is_primary));
  const needsDetails = !contacts.length || customer.display_name.toLowerCase() === "customer";
  const details = [
    [t("customers.type"), t(`customers.${customer.type}`)],
    [t("customerForm.company_name"), customer.company_name],
    [t("customers.source"), customer.source],
    [t("fields.payment_terms_days"), customer.payment_terms_days?.toString()],
    [t("fields.sms_consent"), customer.sms_consent ? t("common.yes") : t("common.no")],
    [t("fields.email_consent"), customer.email_consent ? t("common.yes") : t("common.no")],
    [t("customers.created"), format.dateTime(new Date(customer.created_at), { dateStyle: "medium", timeZone: company.timezone })],
  ].filter(([, value]) => value);
  const iconLink = buttonClass({ variant: "secondary", size: "icon" });

  return (
    <>
      <PageHeader
        title={customer.display_name}
        action={
          !customer.deleted_at && (
            <Link href={`/customers/${customer.id}/edit`} className={buttonClass({ variant: "outline" })}>
              <Pencil aria-hidden />
              {t("common.edit")}
            </Link>
          )
        }
      />
      <div className="grid gap-4">
        {customer.deleted_at && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning p-4 text-warning-foreground">
            <p>
              <span className="block font-semibold">{t("customers.deleted")}</span>
              {t("customers.deletedHint")}
            </p>
            <form action={setCustomerDeleted}>
              <input type="hidden" name="id" value={customer.id} />
              <input type="hidden" name="deleted" value="false" />
              <SubmitButton variant="outline" className="text-foreground">{t("common.restore")}</SubmitButton>
            </form>
          </div>
        )}
        {customer.do_not_service && (
          <p className="rounded-xl bg-destructive/10 p-4 text-destructive">
            <span className="block font-semibold">{t("customers.doNotService")}</span>
            {t("customers.doNotServiceHint")}
          </p>
        )}
        {needsDetails && !customer.deleted_at && (
          <div>
            <Badge className="bg-warning text-warning-foreground">{t("customers.needsDetails")}</Badge>
          </div>
        )}
        <section className="grid gap-3">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{t("jobs.title")}</h2>
            {!customer.deleted_at && !customer.do_not_service && (
              <Link href={`/jobs/new?customer=${customer.id}`} className={buttonClass()}>
                <Plus aria-hidden />
                {t("jobs.new")}
              </Link>
            )}
          </div>
          {jobs.rows.length ? (
            <JobList jobs={jobs.rows} timezone={company.timezone} showCustomer={false} />
          ) : (
            <p className="text-muted-foreground">{t("jobs.noJobs")}</p>
          )}
          {jobs.total > jobs.rows.length && (
            <Link href={`/jobs?q=${encodeURIComponent(customer.display_name)}`} className="text-primary underline underline-offset-4">{t("jobs.all")}</Link>
          )}
        </section>
        <div className="grid gap-4 md:grid-cols-2 md:items-start">
          <div className="grid gap-4">
            <Panel title={t("customers.contact")}>
              {contacts.length === 0 ? (
                <p className="text-muted-foreground">{t("customers.noContacts")}</p>
              ) : (
                <ul className="grid gap-3">
                  {contacts.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 break-words">
                        {c.type === "phone" ? formatPhone(c.value) : c.value}
                        {c.label && <span className="block text-sm text-muted-foreground">{c.label}</span>}
                      </span>
                      <span className="flex shrink-0 gap-2">
                        {c.type === "phone" ? (
                          <>
                            <a href={phoneHref("sms", c.value)} className={iconLink} aria-label={`${t("customers.sms")}: ${c.value}`}>
                              <MessageSquare aria-hidden />
                            </a>
                            <a href={phoneHref("tel", c.value)} className={buttonClass({ size: "icon" })} aria-label={`${t("customers.call")}: ${c.value}`}>
                              <Phone aria-hidden />
                            </a>
                          </>
                        ) : (
                          <a href={`mailto:${encodeURIComponent(c.value)}`} className={iconLink} aria-label={`${t("customers.sendEmail")}: ${c.value}`}>
                            <Mail aria-hidden />
                          </a>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title={t("customers.addresses")}>
              {customer.addresses.length === 0 ? (
                <p className="text-muted-foreground">{t("customers.noAddresses")}</p>
              ) : (
                <ul className="grid gap-3">
                  {customer.addresses.map((a) => {
                    const cityLine = [a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
                    return (
                      <li key={a.id} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-words">
                          {a.is_office && <span className="block text-sm font-semibold">{t("customers.office")}</span>}
                          {[a.street, a.unit].filter(Boolean).join(", ")}
                          {cityLine && <span className="block">{cityLine}</span>}
                          {a.note && <span className="block text-sm text-muted-foreground">{a.note}</span>}
                        </span>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${a.street}, ${cityLine}`)}`}
                          target="_blank"
                          rel="noreferrer"
                          className={iconLink}
                          aria-label={`${t("customers.route")}: ${a.street}`}
                        >
                          <MapPin aria-hidden />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
            <Panel title={t("customers.details")}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                {details.map(([name, value]) => (
                  <div key={name} className="contents">
                    <dt className="text-muted-foreground">{name}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                ))}
                {customer.billsTo && (
                  <>
                    <dt className="text-muted-foreground">{t("customers.billsTo")}</dt>
                    <dd>
                      <Link href={`/customers/${customer.billsTo.id}`} className="text-primary underline underline-offset-4">
                        {customer.billsTo.display_name}
                      </Link>
                    </dd>
                  </>
                )}
              </dl>
            </Panel>
          </div>
          <Panel title={t("customers.history")}>
            <HistoryList events={history} timezone={company.timezone} limit={HISTORY_LIMIT} />
          </Panel>
        </div>
        {!customer.deleted_at && (
          <div>
            <ConfirmAction
              label={t("common.delete")}
              title={t("customers.deleteConfirm", { name: customer.display_name })}
              hint={t("customers.deleteConfirmHint")}
              fields={{ id: customer.id, deleted: "true" }}
              action={setCustomerDeleted}
            />
          </div>
        )}
      </div>
    </>
  );
}
