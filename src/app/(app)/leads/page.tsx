import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Phone, Plus } from "lucide-react";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader } from "@/components/panel";
import { LinkTabs } from "@/components/tabs";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPhone } from "@/lib/phone";
import { leadListSchema, leadTabs } from "@/schemas/lead";
import { MANAGERS, requireCompany } from "@/server/context";
import { LEAD_PAGE, listLeads } from "@/server/leads";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("leads") };
}

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const { company } = await requireCompany(MANAGERS);
  const query = leadListSchema.parse(await searchParams);
  const [{ rows, total }, t, format] = await Promise.all([listLeads(query), getTranslations(), getFormatter()]);
  const link = (tab: string) => `/leads?${new URLSearchParams(Object.entries({ tab, q: query.q }).filter(([, v]) => v))}`;
  return (
    <>
      <PageHeader title={t("nav.leads")} action={<span className="flex gap-2">
        <Link href="/calls" className={buttonClass({ variant: "outline" })}><Phone aria-hidden />{t("calls.title")}</Link>
        <Link href="/leads/new" className={buttonClass()}><Plus aria-hidden />{t("leads.new")}</Link>
      </span>} />
      <LinkTabs label={t("nav.leads")} tabs={leadTabs.map((tab) => ({ href: link(tab), name: t(`leads.tabs.${tab}`), active: tab === query.tab }))} />
      <form role="search" className="mb-4 flex gap-2" key={query.q}>
        <input type="hidden" name="tab" value={query.tab} />
        <Input name="q" type="search" defaultValue={query.q} aria-label={t("leads.search")} placeholder={t("leads.search")} />
        <Button type="submit" variant="secondary">{t("common.search")}</Button>
      </form>
      {rows.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((lead) => (
            <li key={lead.id}>
              <Link href={`/leads/${lead.id}`} className="grid gap-0.5 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="min-w-0 font-semibold break-words">{lead.name || formatPhone(lead.phone) || lead.email}</span>
                  <span className="text-sm text-muted-foreground">{format.dateTime(new Date(lead.created_at), { dateStyle: "medium", timeStyle: "short", timeZone: company.timezone })}</span>
                </span>
                {lead.note && <span className="line-clamp-2 break-words">{lead.note}</span>}
                <span className="text-sm break-words text-muted-foreground">{[lead.name && formatPhone(lead.phone), lead.address, lead.source].filter(Boolean).join(", ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t("leads.empty")} hint={t("leads.emptyHint")} />
      )}
      <Pager path="/leads" query={query} page={query.page} pages={Math.ceil(total / LEAD_PAGE)} />
    </>
  );
}
