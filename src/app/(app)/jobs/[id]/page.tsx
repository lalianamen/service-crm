import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Copy, ListChecks, MapPin, MessageSquare, Pencil, Phone, RotateCcw } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { active, isBought } from "@/domain/blocks";
import { formatCents, lineTotal } from "@/domain/money";
import { LicenseWarning } from "@/features/documents/license-warning";
import { Stages } from "@/features/documents/stages";
import { MoneyPanel } from "@/features/documents/money-panel";
import { HistoryList } from "@/features/customers/history-list";
import { JobFiles } from "@/features/jobs/job-files";
import { JobSteps } from "@/features/jobs/job-steps";
import { NameForm } from "@/features/jobs/name-form";
import { StatusBadge } from "@/features/jobs/status-badge";
import { env } from "@/lib/env";
import { formatPhone, phoneHref } from "@/lib/phone";
import { toLocalInput } from "@/lib/time";
import { itemKinds } from "@/schemas/job";
import { MANAGERS, requireCompany } from "@/server/context";
import { getHistory } from "@/server/customers";
import { cancelJob, setJobDeleted } from "@/server/job-actions";
import { getJobFiles } from "@/server/files";
import { getJobMoney, todayIn } from "@/server/invoices";
import { getJob, listJobs } from "@/server/jobs";
import { saveTemplate } from "@/server/template-actions";

const HISTORY_LIMIT = 100;

export default async function JobPage({ params }: PageProps<"/jobs/[id]">) {
  const { id } = await params;
  const { company } = await requireCompany();
  const manager = MANAGERS.includes(company.role);
  const [job, history, files, returns, money, t, format] = await Promise.all([
    getJob(id),
    manager ? getHistory({ type: "job", id }, HISTORY_LIMIT) : null,
    getJobFiles(id),
    manager ? listJobs({ callbackOf: id }) : null,
    manager ? getJobMoney(id) : null,
    getTranslations(),
    getFormatter(),
  ]);
  const time = (iso: string | null) =>
    iso && format.dateTime(new Date(iso), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: company.timezone });
  const cityLine = [job.city, [job.state, job.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const { totals } = job;
  const counted = active(job.items, job.blocks_off);
  const iconLink = buttonClass({ variant: "secondary", size: "icon" });
  return (
    <>
      <PageHeader
        title={job.title || t("jobs.number", { number: job.number })}
        action={
          manager && !job.deleted_at && (
            <Link href={`/jobs/${job.id}/edit`} className={buttonClass({ variant: "outline" })}>
              <Pencil aria-hidden />
              {t("common.edit")}
            </Link>
          )
        }
      />
      {manager && <Stages at="job" estimate={job.estimate} job={job} invoice={money?.invoice ?? null} />}
      <div className="grid gap-4">
        <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
          {t("jobs.number", { number: job.number })}
          <StatusBadge status={job.status} mode={job.work_mode} />
          {job.callbackOf && <Badge variant="outline">{t("jobs.callback")}</Badge>}
          {job.job_type && <span>{job.job_type}</span>}
          {job.tags.map((tag) => <Badge key={tag} variant="outline">{tag}</Badge>)}
          {job.assignees.length > 0 && <span className="break-words">{job.assignees.map((a) => a.name).join(", ")}</span>}
        </p>
        {(job.callbackOf || Boolean(returns?.rows.length)) && (
          <p className="flex flex-wrap gap-x-4 gap-y-2">
            {job.callbackOf && (
              <Link href={`/jobs/${job.callbackOf.id}`} className="text-primary underline underline-offset-4">{t("jobs.callbackOf", { number: job.callbackOf.number })}</Link>
            )}
            {returns?.rows.map((r) => (
              <Link key={r.id} href={`/jobs/${r.id}`} className="text-primary underline underline-offset-4">{t("jobs.returned", { number: r.number })}</Link>
            ))}
          </p>
        )}
        {job.deleted_at && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning p-4 text-warning-foreground">
            <p>
              <span className="block font-semibold">{t("jobs.deleted")}</span>
              {t("jobs.deletedHint")}
            </p>
            <form action={setJobDeleted}>
              <input type="hidden" name="id" value={job.id} />
              <input type="hidden" name="deleted" value="false" />
              <SubmitButton variant="outline" className="text-foreground">{t("common.restore")}</SubmitButton>
            </form>
          </div>
        )}
        {manager && job.status !== "completed" && job.status !== "canceled" && <LicenseWarning total={totals.total} license={company.license_number} />}
        {!job.deleted_at && (
          <Panel title={t("jobs.steps")}>
            <JobSteps
              key={job.updated_at}
              id={job.id}
              status={job.status}
              mode={job.work_mode}
              canPlan={manager}
              now={toLocalInput(new Date(), company.timezone)}
              times={{
                scheduled: time(job.scheduled_start),
                on_my_way: time(job.on_my_way_at),
                in_progress: time(job.started_at),
                completed: time(job.completed_at),
              }}
            />
          </Panel>
        )}
        <div className="grid gap-4 md:grid-cols-[3fr_2fr] md:items-start">
          <Panel
            title={t("jobs.items")}
            action={
              !job.deleted_at && counted.some((i) => isBought(i.kind)) && (
                <Link href={`/jobs/${job.id}/pick-list`} className={buttonClass({ variant: "outline", size: "sm" })}><ListChecks aria-hidden />{t("pickList.title")}</Link>
              )
            }
          >
            {counted.length === 0 && <p className="text-muted-foreground">{t("jobs.noItems")}</p>}
            {itemKinds.map((kind) => {
              const lines = counted.filter((i) => i.kind === kind);
              return lines.length > 0 && (
                <section key={kind} className="mb-4" aria-label={t(`kinds.${kind}`)}>
                  <h3 className="border-b pb-1 text-sm font-semibold text-muted-foreground">{t(`kinds.${kind}`)}</h3>
                  <ul className="divide-y">
                    {lines.map((line) => (
                      <li key={line.id} className="grid grid-cols-[1fr_auto] gap-x-4 py-2">
                        <span className="min-w-0 break-words">
                          {line.name}
                          {line.kind === "warranty" ? line.unit && <span className="text-muted-foreground"> {line.unit}</span> : line.quantity !== 1 && (
                            <span className="text-muted-foreground"> {line.quantity}{line.unit && ` ${line.unit}`} × {formatCents(line.price_cents)}</span>
                          )}
                        </span>
                        <span className="text-right tabular-nums">{(line.kind !== "warranty" || lineTotal(line) > 0) && formatCents(lineTotal(line))}</span>
                        {line.description && <span className="col-span-2 text-sm break-words whitespace-pre-line text-muted-foreground">{line.description}</span>}
                        {line.children.map((child) => (
                          <span key={child.id} className="col-span-2 grid grid-cols-[1fr_auto] gap-4 border-l-2 pl-3 text-sm">
                            <span className="min-w-0 break-words">{child.name}{child.quantity !== 1 && ` × ${child.quantity}`}</span>
                            <span className="text-muted-foreground tabular-nums">{child.price_cents > 0 && formatCents(lineTotal(child))}</span>
                          </span>
                        ))}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {manager && itemKinds.filter((k) => job.blocks_off.includes(k) && job.items.some((i) => i.kind === k)).map((kind) => (
              <p key={kind} className="mb-3 text-sm text-muted-foreground"><span className="font-semibold">{t(`kinds.${kind}`)}.</span> {t("blocks.offNote")} {t("blocks.kept", { count: job.items.filter((i) => i.kind === kind).length })}</p>
            ))}
            <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-t pt-3 tabular-nums">
              {(totals.discount > 0 || totals.tax > 0) && (
                <>
                  <dt className="text-muted-foreground">{t("jobs.subtotal")}</dt>
                  <dd className="text-right">{formatCents(totals.subtotal)}</dd>
                </>
              )}
              {totals.discount > 0 && (
                <>
                  <dt className="text-muted-foreground">{t("jobs.discount")}</dt>
                  <dd className="text-right">−{formatCents(totals.discount)}</dd>
                </>
              )}
              {totals.tax > 0 && (
                <>
                  <dt className="text-muted-foreground">{t("jobs.tax")} {job.tax_rate}%</dt>
                  <dd className="text-right">{formatCents(totals.tax)}</dd>
                </>
              )}
              <dt className="text-lg font-semibold">{t("jobs.total")}</dt>
              <dd className="text-right text-lg font-semibold">{formatCents(totals.total)}</dd>
            </dl>
            {job.profit && (
              <div className="mt-3 rounded-lg bg-muted p-3 text-sm">
                <dl className="grid grid-cols-[1fr_auto] gap-y-1 tabular-nums">
                  <dt>{t("jobs.costs")}</dt>
                  <dd className="text-right">{formatCents(job.profit.cost)}</dd>
                  <dt className="font-semibold">{t("jobs.profit")}</dt>
                  <dd className="text-right font-semibold">{formatCents(job.profit.profit)}</dd>
                </dl>
                <p className="mt-1 text-muted-foreground">{job.profit.incomplete ? t("jobs.profitPart") : t("jobs.profitHint")}</p>
              </div>
            )}
          </Panel>
          <div className="grid gap-4">
            {money && <MoneyPanel job={job.id} money={money} today={todayIn(company.timezone)} canChange={!job.deleted_at} showInvoice />}
            <Panel title={t("jobs.customer")}>
              {manager ? (
                <Link href={`/customers/${job.customer_id}`} className="font-semibold break-words text-primary underline underline-offset-4">{job.customer.name}</Link>
              ) : (
                <p className="font-semibold break-words">{job.customer.name}</p>
              )}
              <ul className="mt-2 grid gap-2">
                {job.customer.phones.map((phone) => (
                  <li key={phone} className="flex items-center justify-between gap-3">
                    {formatPhone(phone)}
                    <span className="flex gap-2">
                      <a href={phoneHref("sms", phone)} className={iconLink} aria-label={`${t("customers.sms")}: ${phone}`}><MessageSquare aria-hidden /></a>
                      <a href={phoneHref("tel", phone)} className={buttonClass({ size: "icon" })} aria-label={`${t("customers.call")}: ${phone}`}><Phone aria-hidden /></a>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
            {job.work_mode === "field" ? (
              <Panel title={t("jobs.place")}>
                {job.street ? (
                  <div className="flex items-center justify-between gap-3">
                    <p className="min-w-0 break-words">
                      {[job.street, job.unit].filter(Boolean).join(", ")}
                      {cityLine && <span className="block">{cityLine}</span>}
                      {job.address_note && <span className="block text-sm text-muted-foreground">{job.address_note}</span>}
                    </p>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${job.street}, ${cityLine}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className={iconLink}
                      aria-label={`${t("customers.route")}: ${job.street}`}
                    >
                      <MapPin aria-hidden />
                    </a>
                  </div>
                ) : (
                  <p className="text-muted-foreground">{t("jobs.noPlace")}</p>
                )}
              </Panel>
            ) : (
              <Panel title={t("jobs.workMode")}>{t("workModes.shop")}</Panel>
            )}
            {job.asset && (
              <Panel title={t("assets.one")}>
                <p className="font-medium break-words">{[job.asset.name, job.asset.model, job.asset.year].filter(Boolean).join(", ")}</p>
                {job.asset.serial && <p className="text-sm break-words text-muted-foreground">{t("assets.serial")}: {job.asset.serial}</p>}
                {job.asset.plate && <p className="text-sm text-muted-foreground">{t("assets.plate")}: {job.asset.plate}</p>}
              </Panel>
            )}
            {job.summary && (
              <Panel title={t("jobs.summary")}>
                <p className="break-words whitespace-pre-line">{job.summary}</p>
              </Panel>
            )}
            {job.note && (
              <Panel title={t("jobs.note")}>
                <p className="break-words whitespace-pre-line">{job.note}</p>
              </Panel>
            )}
          </div>
        </div>
        {env.files && (files.length > 0 || !job.deleted_at) && (
          <Panel title={t("files.title")}>
            <JobFiles jobId={job.id} files={files} canAdd={!job.deleted_at} />
          </Panel>
        )}
        {manager && !job.deleted_at && (
          <Panel title={t("jobs.next")}>
            <div className="grid gap-4">
              <div className="flex flex-wrap gap-3">
                <Link href={`/jobs/new?copy=${job.id}`} className={buttonClass({ variant: "outline" })}><Copy aria-hidden />{t("jobs.copy")}</Link>
                <Link href={`/jobs/new?callback=${job.id}`} className={buttonClass({ variant: "outline" })}><RotateCcw aria-hidden />{t("jobs.callback")}</Link>
              </div>
              {job.items.length > 0 && (
                <div className="grid gap-2">
                  <p className="text-sm text-muted-foreground">{t("templates.saveHint")}</p>
                  <NameForm label={t("templates.name")} submit={t("templates.save")} initial={job.title} max={200} fields={{ job: job.id }} action={saveTemplate} />
                </div>
              )}
            </div>
          </Panel>
        )}
        {history && (
          <Panel title={t("customers.history")}>
            <HistoryList events={history} timezone={company.timezone} limit={HISTORY_LIMIT} />
          </Panel>
        )}
        {manager && !job.deleted_at && (
          <div className="flex flex-wrap gap-3">
            {job.status !== "canceled" && (
              <ConfirmAction
                variant="outline"
                label={t("jobs.cancelJob")}
                title={t("jobs.cancelConfirm", { number: job.number })}
                hint={t("jobs.cancelHint")}
                fields={{ id: job.id }}
                action={cancelJob}
              />
            )}
            <ConfirmAction
              label={t("common.delete")}
              title={t("jobs.deleteConfirm", { number: job.number })}
              hint={t("jobs.deleteHint")}
              fields={{ id: job.id, deleted: "true" }}
              action={setJobDeleted}
            />
          </div>
        )}
      </div>
    </>
  );
}
