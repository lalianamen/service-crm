import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader } from "@/components/panel";
import { Badge } from "@/components/ui/badge";
import { formatPhone, phoneHref } from "@/lib/phone";
import { CALL_PAGE, listCalls } from "@/server/calls";
import { MANAGERS, requireCompany } from "@/server/context";

export async function generateMetadata() {
  return { title: (await getTranslations("calls"))("title") };
}

export default async function CallsPage({ searchParams }: PageProps<"/calls">) {
  const { company } = await requireCompany(MANAGERS);
  const page = z.coerce.number().int().min(1).max(100_000).catch(1).parse((await searchParams).page);
  const [{ rows, total }, t, format] = await Promise.all([listCalls(page), getTranslations("calls"), getFormatter()]);
  const link = "inline-flex min-h-11 items-center underline underline-offset-4";
  return (
    <>
      <PageHeader title={t("title")} />
      {rows.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((call) => (
            <li key={call.id} className="grid gap-1 px-4 py-3">
              <span className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="min-w-0 font-semibold break-words">{call.customer ?? (call.lead || formatPhone(call.caller) || t("hidden"))}</span>
                <Badge variant={call.outcome === "missed" ? "destructive" : "outline"}>{t(`outcomes.${call.outcome as "missed"}`)}</Badge>
              </span>
              <span className="text-sm text-muted-foreground">
                {format.dateTime(new Date(call.created_at), { dateStyle: "medium", timeStyle: "short", timeZone: company.timezone })}
                {call.seconds !== null && `, ${t("length", { minutes: Math.floor(call.seconds / 60), seconds: call.seconds % 60 })}`}
              </span>
              <span className="flex flex-wrap gap-x-4">
                {/\d{7}/.test(call.caller) && <a href={phoneHref("tel", call.caller)} className={link}>{t("back", { number: formatPhone(call.caller) })}</a>}
                {call.lead_id && <Link href={`/leads/${call.lead_id}`} className={link}>{t("lead")}</Link>}
                {call.customer_id && <Link href={`/customers/${call.customer_id}`} className={link}>{t("customer")}</Link>}
              </span>
              {call.turns.length > 0 && (
                <details>
                  <summary className={`${link} cursor-pointer`}>{t("text")}</summary>
                  <dl className="grid gap-2 border-l-2 pl-3">
                    {call.turns.map((turn, i) => <div key={i}><dt className="text-sm text-muted-foreground">{t(turn.who)}</dt><dd className="break-words">{turn.text}</dd></div>)}
                  </dl>
                </details>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t("empty")} hint={t("emptyHint")} />
      )}
      <Pager path="/calls" query={{}} page={page} pages={Math.ceil(total / CALL_PAGE)} />
    </>
  );
}
