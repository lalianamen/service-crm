import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { formatCents } from "@/domain/money";
import { paymentMethods } from "@/schemas/document";
import type { HistoryEvent } from "@/server/customers";
import en from "../../../messages/en.json";

/** Everything one press of "Save" changed, in the order it happened. */
function group(events: HistoryEvent[], together: boolean) {
  const groups: HistoryEvent[][] = [];
  for (const event of events) {
    const last = groups.at(-1)?.[0];
    if (last && last.created_at === event.created_at && (together || last.entity_id === event.entity_id) && last.actor_user_id === event.actor_user_id)
      groups.at(-1)!.unshift(event);
    else groups.push([event]);
  }
  return groups;
}

function mainEvent(all: HistoryEvent[]) {
  const whole = all.filter((e) => !/^(item|assignee|file|contact|address|asset|option|invoice|payment)_/.test(e.event_type));
  return whole.find((e) => e.entity_type === "job") ?? whole[0] ?? all.find((e) => e.entity_type === "job" || e.entity_type === "estimate") ?? all[0];
}

type Change = { from: unknown; to: unknown };

/** Events as people read them: who, when, and what exactly changed. */
export async function HistoryList({ events, timezone, limit, showSubject }: {
  events: HistoryEvent[];
  timezone: string;
  limit?: number;
  showSubject?: boolean;
}) {
  const t = await getTranslations();
  const format = await getFormatter();
  if (!events.length) return <p className="text-muted-foreground">{t("history.empty")}</p>;

  const value = (v: unknown, field: string): string => {
    if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return t("common.empty");
    const kinds: Record<string, string> = { service: t("kinds.service"), equipment: t("kinds.equipment"), material: t("kinds.material"), warranty: t("kinds.warranty") };
    if (field === "blocks_off") return (v as string[]).map((k) => kinds[k]).join(", ");
    if (field === "block_show") {
      const shows: Record<string, string> = { names: t("blocks.names"), hidden: t("blocks.hidden") };
      return Object.entries(v).map(([k, show]) => `${kinds[k]} ${shows[show as string]}`).join(", ") || t("blocks.prices");
    }
    if (Array.isArray(v)) return v.join(", ");
    if (typeof v === "boolean") return v ? t("common.yes") : t("common.no");
    if (field.endsWith("_cents")) return formatCents(Number(v));
    if (/_on$|_date$|_until$/.test(field)) return format.dateTime(new Date(`${v}T00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
    if (field.endsWith("_at") || field === "scheduled_start")
      return format.dateTime(new Date(String(v)), { dateStyle: "medium", timeStyle: "short", timeZone: timezone });
    const names: Record<string, Record<string, string>> = {
      type: { homeowner: t("customers.homeowner"), business: t("customers.business"), phone: t("customerForm.phone"), email: t("customerForm.email") },
      role: { owner: t("roles.owner"), office: t("roles.office"), technician: t("roles.technician") },
      status: {
        unscheduled: t("statuses.unscheduled"), scheduled: t("statuses.scheduled"), on_my_way: t("statuses.on_my_way"),
        in_progress: t("statuses.in_progress"), completed: t("statuses.completed"), canceled: t("statuses.canceled"),
        draft: t("estimates.statuses.draft"), sent: t("send.done"), approved: t("estimates.statuses.approved"), declined: t("estimates.statuses.declined"), void: t("payStatuses.void"),
      },
      outcome: { open: t("estimates.tabs.open"), won: t("estimates.tabs.won"), lost: t("estimates.tabs.lost") },
      kind: { payment: t("payments.kinds.payment"), deposit: t("payments.kinds.deposit"), refund: t("payments.kinds.refund"), ...kinds },
      method: Object.fromEntries(paymentMethods.map((m) => [m, t(`payments.methods.${m}`)])),
      industry: { hvac: t("industries.hvac"), field: t("industries.field"), shop: t("industries.shop") },
      work_mode: { field: t("workModes.field"), shop: t("workModes.shop") },
    };
    return names[field]?.[String(v)] ?? String(v);
  };

  return (
    <>
      <ol className="grid gap-4">
        {group(events, Boolean(showSubject)).map((all) => {
          // in a list of everything one line for a save is enough: the job or the customer itself, not each part of it
          const shown = showSubject ? [mainEvent(all)] : all;
          return (
            <li key={all[0].id} className="border-l-2 border-border pl-3">
              {shown.map((event) => {
                const data = event.data as { label?: string; changes?: Record<string, Change> };
                const title = `${event.entity_type}_${event.event_type}`;
                const created = event.event_type.endsWith("created");
                const part = /^(item|assignee|file|asset|option)_|sent_|^customer_|^merged$/.test(event.event_type);
                const changes = part && created && event.event_type.startsWith("assignee") ? [] : Object.entries(data.changes ?? {}).filter(
                  // the payer is stored as an id, which says nothing to a reader; the name of a part is in its title
                  ([field, change]) => field in en.fields && field !== "bills_to_customer_id" && !(part && created && field === "name")
                    // a new record without tags has nothing to tell about them
                    && !(created && change.to && typeof change.to === "object" && !Object.keys(change.to).length),
                );
                const label = showSubject && ["job", "estimate", "lead"].includes(event.entity_type) ? (
                  <Link href={`/${event.entity_type}s/${event.entity_id}`} className="underline underline-offset-4">{data.label}</Link>
                ) : data.label;
                return (
                  <div key={event.id} className="mt-2 first:mt-0">
                    <p className="font-medium">
                      {title in en.history ? t(`history.${title as "customer_created"}`) : title}
                      {(showSubject || part) && data.label && <span className="break-words">: {label}</span>}
                    </p>
                    {!showSubject && changes.length > 0 && (
                      <ul className="mt-1 text-sm break-words">
                        {changes.map(([field, change]) => {
                          const name = t(`fields.${field as keyof typeof en.fields}`);
                          return (
                            <li key={field}>
                              {created
                                ? t("history.set", { field: name, to: value(change.to, field) })
                                : t("history.change", { field: name, from: value(change.from, field), to: value(change.to, field) })}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
              <p className="text-sm text-muted-foreground">
                {all[0].actor_name || t("history.system")},{" "}
                <time dateTime={all[0].created_at}>
                  {format.dateTime(new Date(all[0].created_at), { dateStyle: "medium", timeStyle: "short", timeZone: timezone })}
                </time>
              </p>
            </li>
          );
        })}
      </ol>
      {limit && events.length === limit && (
        <p className="mt-4 text-sm text-muted-foreground">{t("history.more", { count: limit })}</p>
      )}
    </>
  );
}
