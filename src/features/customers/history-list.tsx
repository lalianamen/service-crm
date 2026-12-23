import { getFormatter, getTranslations } from "next-intl/server";
import type { HistoryEvent } from "@/server/customers";
import en from "../../../messages/en.json";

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
    if (v === null || v === undefined || v === "") return t("common.empty");
    if (typeof v === "boolean") return v ? t("common.yes") : t("common.no");
    const names: Record<string, Record<string, string>> = {
      type: { homeowner: t("customers.homeowner"), business: t("customers.business"), phone: t("customerForm.phone"), email: t("customerForm.email") },
      role: { owner: t("roles.owner"), office: t("roles.office"), technician: t("roles.technician") },
      industry: { hvac: t("industries.hvac"), field: t("industries.field"), shop: t("industries.shop") },
      work_mode: { field: t("workModes.field"), shop: t("workModes.shop") },
    };
    return names[field]?.[String(v)] ?? String(v);
  };

  return (
    <>
      <ol className="grid gap-4">
        {events.map((event) => {
          const data = event.data as { label?: string; changes?: Record<string, Change> };
          const title = `${event.entity_type}_${event.event_type}`;
          const created = event.event_type.endsWith("created");
          const changes = Object.entries(data.changes ?? {}).filter(
            // the payer is stored as an id, which says nothing to a reader
            ([field]) => field in en.fields && field !== "bills_to_customer_id",
          );
          return (
            <li key={event.id} className="border-l-2 border-border pl-3">
              <p className="font-medium">
                {title in en.history ? t(`history.${title as "customer_created"}`) : title}
                {showSubject && data.label && <span className="break-words">: {data.label}</span>}
              </p>
              <p className="text-sm text-muted-foreground">
                {event.actor_name || t("history.system")},{" "}
                <time dateTime={event.created_at}>
                  {format.dateTime(new Date(event.created_at), { dateStyle: "medium", timeStyle: "short", timeZone: timezone })}
                </time>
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
