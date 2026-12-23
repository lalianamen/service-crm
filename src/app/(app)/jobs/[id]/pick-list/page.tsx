import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Check } from "lucide-react";
import { EmptyState, PageHeader, Panel } from "@/components/panel";
import { PrintButton } from "@/components/print-button";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui/button";
import { active, isBought } from "@/domain/blocks";
import { formatCents, lineTotal } from "@/domain/money";
import { cn } from "@/lib/utils";
import { MANAGERS, requireCompany } from "@/server/context";
import { setPicked } from "@/server/job-actions";
import { getJob } from "@/server/jobs";

/** What to take and where, for whoever drives to the suppliers. Purchase prices are shown only on request, and never to a technician. */
export default async function PickListPage({ params, searchParams }: PageProps<"/jobs/[id]/pick-list">) {
  const { id } = await params;
  const { company } = await requireCompany();
  const manager = MANAGERS.includes(company.role);
  const costs = manager && (await searchParams).costs === "1";
  const [job, t] = await Promise.all([getJob(id), getTranslations()]);
  if (job.deleted_at) notFound();
  const items = active(job.items, job.blocks_off).filter((i) => isBought(i.kind));
  const groups = new Map<string, typeof items>();
  // things without a supplier come last, there is nowhere to drive for them yet
  for (const item of items.toSorted((a, b) => Number(!a.supplier) - Number(!b.supplier) || a.supplier.localeCompare(b.supplier)))
    groups.set(item.supplier.toLowerCase(), [...(groups.get(item.supplier.toLowerCase()) ?? []), item]);
  const costOf = (item: (typeof items)[number]) => (item.cost_cents === null ? null : lineTotal({ quantity: item.quantity, price_cents: item.cost_cents, taxable: false }));
  const sum = (list: typeof items) => list.reduce((all, item) => all + (costOf(item) ?? 0), 0);
  return (
    <>
      <PageHeader title={`${t("pickList.title")}: ${t("jobs.number", { number: job.number })}`} action={items.length > 0 && <PrintButton label={t("pickList.print")} />} />
      <div className="grid gap-4">
        <p className="text-muted-foreground">
          {[job.title, job.customer.name].filter(Boolean).join(", ")}
          {job.street && <span className="block">{[job.street, job.unit, job.city].filter(Boolean).join(", ")}</span>}
        </p>
        {manager && items.length > 0 && (
          <p className="flex flex-wrap gap-x-5 print:hidden">
            <Link href={`/jobs/${id}/pick-list${costs ? "" : "?costs=1"}`} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">{t(costs ? "pickList.hideCosts" : "pickList.showCosts")}</Link>
            <Link href={`/jobs/${id}/edit`} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">{t("pickList.change")}</Link>
          </p>
        )}
        {items.length === 0 && (
          <EmptyState title={t("pickList.empty")} hint={t("pickList.emptyHint")} action={manager && <Link href={`/jobs/${id}/edit`} className={buttonClass()}>{t("common.edit")}</Link>} />
        )}
        {[...groups.values()].map((list) => (
          <Panel key={list[0].supplier} className="break-inside-avoid" title={list[0].supplier || t("pickList.noSupplier")} action={costs && <span className="font-semibold tabular-nums">{formatCents(sum(list))}</span>}>
            {(["equipment", "material"] as const).map((kind) => {
              const part = list.filter((i) => i.kind === kind);
              return part.length > 0 && (
                <section key={kind} aria-label={t(`kinds.${kind}`)} className="mb-3 last:mb-0">
                  <h3 className="border-b pb-1 text-sm font-semibold text-muted-foreground">{t(`kinds.${kind}`)}</h3>
                  <ul className="divide-y">
                    {part.map((item) => (
                      <li key={item.id} className="flex items-center gap-3 py-2">
                        <form action={setPicked}>
                          <input type="hidden" name="job" value={job.id} />
                          <input type="hidden" name="id" value={item.id} />
                          <input type="hidden" name="picked" value={String(!item.picked_at)} />
                          <SubmitButton variant={item.picked_at ? "default" : "outline"} size="icon" aria-pressed={Boolean(item.picked_at)} aria-label={`${t("pickList.picked")}: ${item.name}`}>
                            <Check className={cn(!item.picked_at && "opacity-0")} aria-hidden />
                          </SubmitButton>
                        </form>
                        <span className={cn("min-w-0 flex-1 break-words", item.picked_at && "text-muted-foreground line-through")}>
                          {item.name}
                          {item.children.map((c) => <span key={c.id} className="block text-sm text-muted-foreground">{c.name}{c.quantity !== 1 && ` × ${c.quantity}`}</span>)}
                        </span>
                        <span className="text-right font-semibold tabular-nums">
                          {item.quantity}{item.unit && ` ${item.unit}`}
                          {costs && <span className="block text-sm font-normal text-muted-foreground">{costOf(item) === null ? "" : formatCents(costOf(item)!)}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </Panel>
        ))}
        {costs && items.length > 0 && <p className="flex justify-between px-4 text-lg font-semibold tabular-nums md:px-5"><span>{t("jobs.total")}</span>{formatCents(sum(items))}</p>}
      </div>
    </>
  );
}
