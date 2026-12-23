import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/panel";
import { LinkTabs } from "@/components/tabs";
import { Button, buttonClass } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { type DayFormat, clashing, daysOf, moveDay, views } from "@/domain/schedule";
import { Agenda } from "@/features/schedule/agenda";
import { Board } from "@/features/schedule/board";
import { cn } from "@/lib/utils";
import { scheduleQuery } from "@/schemas/schedule";
import { requireCompany } from "@/server/context";
import { todayIn } from "@/server/invoices";
import { getJobDefaults, listJobs } from "@/server/jobs";
import { getVisits } from "@/server/schedule";

export async function generateMetadata() {
  return { title: (await getTranslations("schedule"))("title") };
}

export default async function SchedulePage({ searchParams }: PageProps<"/schedule">) {
  const { company } = await requireCompany();
  const manager = company.role !== "technician";
  const query = scheduleQuery.parse(await searchParams);
  const { view } = query;
  const today = todayIn(company.timezone);
  const date = query.date || today;
  const [t, format, locale] = await Promise.all([getTranslations("schedule"), getFormatter(), getLocale()]);
  const days = daysOf(view, date, locale === "en");
  const [all, waiting, people] = await Promise.all([
    getVisits(days[0], days.at(-1)!),
    manager ? listJobs({ tab: "unscheduled" }) : { rows: [], total: 0 },
    manager ? getJobDefaults().then((d) => d.people) : [],
  ]);
  const visits = query.person ? all.filter((v) => v.people.includes(query.person)) : all;
  const clashes = clashing(all.filter((v) => v.planned && v.status !== "completed"));
  const href = (next: Partial<typeof query>) => `/schedule?${new URLSearchParams(Object.entries({ ...query, date, ...next }).filter(([, v]) => v))}`;
  const dayName = (day: string, options: DayFormat) => format.dateTime(new Date(`${day}T12:00Z`), { ...options, timeZone: "UTC" });
  const title = view === "month" ? dayName(date, { month: "long", year: "numeric" })
    : view === "day" ? dayName(date, { weekday: "long", day: "numeric", month: "long" })
    : `${dayName(days[0], { day: "numeric", month: "short" })} – ${dayName(days.at(-1)!, { day: "numeric", month: "short", year: "numeric" })}`;
  const busy = days.filter((day) => visits.some((v) => v.start.startsWith(day)));
  return (
    <>
      <PageHeader title={t("title")} />
      <LinkTabs label={t("title")} tabs={views.map((v) => ({ href: href({ view: v }), name: t(`views.${v}`), active: v === view }))} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={href({ date: moveDay(view, date, -1) })} aria-label={t("prev")} className={buttonClass({ variant: "outline", className: "size-11 px-0" })}><ChevronLeft aria-hidden /></Link>
        <Link href={href({ date: "" })} className={buttonClass({ variant: "outline", className: "min-h-11" })}>{t("today")}</Link>
        <Link href={href({ date: moveDay(view, date, 1) })} aria-label={t("next")} className={buttonClass({ variant: "outline", className: "size-11 px-0" })}><ChevronRight aria-hidden /></Link>
        <h2 className="text-lg font-semibold first-letter:uppercase">{title}</h2>
        {people.length > 1 && (
          <form className="flex gap-2 sm:ml-auto">
            <input type="hidden" name="view" value={view} />
            <input type="hidden" name="date" value={date} />
            <NativeSelect name="person" aria-label={t("person")} defaultValue={query.person}>
              <Option value="">{t("everyone")}</Option>
              {people.map((p) => <Option key={p.id} value={p.id}>{p.name}</Option>)}
            </NativeSelect>
            <Button type="submit" variant="secondary">OK</Button>
          </form>
        )}
      </div>
      {view !== "month" && (
        <div className={cn("mb-6 grid gap-4", view !== "list" && "md:hidden")}>
          {busy.map((day) => (
            <section key={day} aria-label={dayName(day, { dateStyle: "long" })} className="grid gap-2">
              {view !== "day" && <h3 className={cn("font-semibold first-letter:uppercase", day === today && "text-primary")}>{dayName(day, { weekday: "long", day: "numeric", month: "long" })}</h3>}
              <Agenda visits={visits.filter((v) => v.start.startsWith(day))} clashes={clashes} canPlan={manager} />
            </section>
          ))}
          {!busy.length && <EmptyState title={t("empty")} />}
        </div>
      )}
      {view !== "list" && (
        <Board
          key={`${view}${date}`} view={view} days={days} date={date} today={today} visits={visits} clashes={[...clashes]} canPlan={manager} waitingTotal={waiting.total}
          waiting={waiting.rows.map(({ id, number, title: name, customer, address }) => ({ id, number, title: name, customer, address }))}
        />
      )}
    </>
  );
}
