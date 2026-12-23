"use client";

import Link from "next/link";
import { useState, useTransition, type DragEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { FormMessage } from "@/components/form-message";
import { type DayFormat, lanes, minutesOf, shift, USUAL_MINUTES, type View } from "@/domain/schedule";
import { cn } from "@/lib/utils";
import { planJob, type PlanResult } from "@/server/schedule-actions";
import type { Visit } from "@/server/schedule";
import { ClashWarning } from "./clash-warning";
import { PlanButton } from "./plan-button";

export type Waiting = { id: string; number: number; title: string; customer: string; address: string };
type Dragged = { id: string; minutes: number; time: string | null; grab: number };

const HOUR = 52;
const STEP = 15;

/** The schedule on a computer: a grid of hours for a day or a week, squares for a month. Jobs are dragged to their time. */
export function Board({ view, days, date, today, visits, clashes, waiting, waitingTotal, canPlan }: {
  view: Exclude<View, "list">; days: string[]; date: string; today: string; visits: Visit[]; clashes: string[]; waiting: Waiting[]; waitingTotal: number; canPlan: boolean;
}) {
  const t = useTranslations("schedule");
  const format = useFormatter();
  const [dragged, setDragged] = useState<Dragged>();
  const [over, setOver] = useState<string>();
  const [result, setResult] = useState<PlanResult>();
  const [pending, run] = useTransition();
  const place = (job: Dragged, start: string) => {
    setDragged(undefined);
    setOver(undefined);
    run(async () => setResult(await planJob({ id: job.id, start, minutes: job.minutes }).catch(() => ({ error: "unknown" as const }))));
  };
  const source = (job: Omit<Dragged, "grab">) =>
    canPlan
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.setData("text/plain", job.id);
            e.dataTransfer.effectAllowed = "move";
            setDragged({ ...job, grab: job.time ? e.clientY - e.currentTarget.getBoundingClientRect().top : 0 });
          },
          onDragEnd: () => { setDragged(undefined); setOver(undefined); },
        }
      : { draggable: false };
  const target = (day: string, startOf: (e: DragEvent, job: Dragged) => string) => ({
    onDragOver: (e: DragEvent) => {
      if (!dragged) return;
      e.preventDefault();
      if (over !== day) setOver(day);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (dragged) place(dragged, startOf(e, dragged));
    },
  });
  const dayName = (day: string, options: DayFormat) => format.dateTime(new Date(`${day}T12:00Z`), { ...options, timeZone: "UTC" });
  const movable = (v: Visit) => v.planned && v.status !== "completed";
  const look = (v: Visit) =>
    cn(
      "overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-left text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
      v.status === "completed" ? "border-success-foreground bg-success text-success-foreground" : clashes.includes(v.id) ? "border-warning-foreground bg-warning text-warning-foreground" : "border-primary bg-secondary text-secondary-foreground",
      canPlan && movable(v) && "cursor-grab",
    );

  const first = Math.min(7, ...visits.map((v) => Math.floor(minutesOf(v.start) / 60)));
  const last = Math.max(20, ...visits.map((v) => Math.min(24, Math.ceil((minutesOf(v.start) + v.minutes) / 60))));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const columns = { gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` };

  return (
    <div className={cn("grid gap-4", canPlan && "xl:grid-cols-[1fr_16rem]", pending && "opacity-60")} aria-busy={pending}>
      <div className="min-w-0">
        {result && <div className="mb-3">{"error" in result ? <FormMessage state={result} /> : <ClashWarning clashes={result.clashes} saved />}</div>}
        {view === "month" ? (
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="grid grid-cols-7 border-b text-center text-sm text-muted-foreground">{days.slice(0, 7).map((d) => <span key={d} className="py-2">{dayName(d, { weekday: "short" })}</span>)}</div>
            <div className="grid grid-cols-7">
              {days.map((day) => {
                const own = visits.filter((v) => v.start.startsWith(day));
                return (
                  <div
                    key={day}
                    data-day={day}
                    className={cn("min-h-16 min-w-0 border-r border-b p-1 md:min-h-28", day.slice(0, 7) !== date.slice(0, 7) && "bg-muted text-muted-foreground", over === day && "bg-accent")}
                    {...target(day, (_, job) => `${day}T${job.time ?? "09:00"}`)}
                  >
                    <Link href={`/schedule?view=day&date=${day}`} aria-label={`${dayName(day, { dateStyle: "long" })}, ${t("visits", { count: own.length })}`} className="grid min-h-8 rounded-md px-1 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50">
                      <span className={cn("text-sm", day === today && "grid size-7 place-items-center rounded-full bg-primary font-semibold text-primary-foreground")}>{Number(day.slice(8))}</span>
                      {own.length > 0 && <span className="text-center text-lg font-semibold tabular-nums md:hidden">{own.length}</span>}
                    </Link>
                    <div className="hidden gap-0.5 md:grid">
                      {own.slice(0, 3).map((v) => (
                        <Link key={v.id} href={`/jobs/${v.id}`} className={cn(look(v), "truncate")} {...(movable(v) ? source({ id: v.id, minutes: v.minutes, time: v.start.slice(11) }) : { draggable: false })}>
                          {v.start.slice(11)} {v.customer}
                        </Link>
                      ))}
                      {own.length > 3 && <Link href={`/schedule?view=day&date=${day}`} className="px-1 text-xs text-muted-foreground underline">+{own.length - 3}</Link>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
            <div className="grid border-b" style={columns}>
              <span />
              {days.map((day) => (
                <Link key={day} href={`/schedule?view=day&date=${day}`} className={cn("grid min-h-11 place-items-center py-1 text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50", day === today && "font-semibold text-primary")}>
                  {dayName(day, { weekday: "short", day: "numeric", month: "short" })}
                </Link>
              ))}
            </div>
            <div className="grid" style={columns}>
              <div aria-hidden>{hours.map((h) => <div key={h} style={{ height: HOUR }} className="pt-0.5 pr-2 text-right text-xs text-muted-foreground tabular-nums">{h}:00</div>)}</div>
              {days.map((day) => {
                const own = visits.filter((v) => v.start.startsWith(day));
                const places = lanes(own);
                return (
                  <div
                    key={day}
                    data-day={day}
                    className={cn("relative border-l", over === day && "bg-accent")}
                    style={{ height: hours.length * HOUR, backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${HOUR}px)` }}
                    {...target(day, (e, job) => {
                      const y = e.clientY - e.currentTarget.getBoundingClientRect().top - job.grab;
                      const minutes = first * 60 + Math.round(((y / HOUR) * 60) / STEP) * STEP;
                      return shift(`${day}T00:00`, Math.min(Math.max(minutes, 0), 24 * 60 - STEP));
                    })}
                  >
                    {own.map((v) => {
                      const { lane, of } = places.get(v.id)!;
                      return (
                        <Link
                          key={v.id}
                          href={`/jobs/${v.id}`}
                          title={`${v.start.slice(11)} ${v.customer}, ${v.title}`}
                          className={cn(look(v), "absolute")}
                          style={{ top: (minutesOf(v.start) / 60 - first) * HOUR + 1, height: Math.max((v.minutes / 60) * HOUR - 2, 22), left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)` }}
                          {...(movable(v) ? source({ id: v.id, minutes: v.minutes, time: v.start.slice(11) }) : { draggable: false })}
                        >
                          <span className="block font-semibold tabular-nums">{v.start.slice(11)}</span>
                          <span className="block break-words">{v.customer}</span>
                          <span className="block opacity-80">{v.title}</span>
                        </Link>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      {canPlan && (
        <section aria-label={t("unscheduled")} className="grid content-start gap-3">
          <h2 className="text-lg font-semibold">{t("unscheduled")}</h2>
          {waiting.length ? <p className="hidden text-sm text-muted-foreground md:block">{t("unscheduledHint")}</p> : <p className="text-muted-foreground">{t("noUnscheduled")}</p>}
          <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-1">
            {waiting.map((job) => (
              <li key={job.id} className={cn("grid gap-2 rounded-xl border bg-card p-3", "md:cursor-grab")} {...source({ id: job.id, minutes: USUAL_MINUTES, time: null })}>
                <Link href={`/jobs/${job.id}`} draggable={false} className="min-w-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="block font-semibold break-words">{job.customer}</span>
                  <span className="block text-sm break-words text-muted-foreground">{[`№${job.number}`, job.title].filter(Boolean).join(", ")}</span>
                  {job.address && <span className="block text-sm break-words text-muted-foreground">{job.address}</span>}
                </Link>
                <PlanButton id={job.id} name={job.customer} start="" suggested={`${date < today ? today : date}T09:00`} />
              </li>
            ))}
          </ul>
          {waitingTotal > waiting.length && <Link href="/jobs?tab=unscheduled" className="text-primary underline">{t("unscheduledAll", { count: waitingTotal })}</Link>}
        </section>
      )}
    </div>
  );
}
