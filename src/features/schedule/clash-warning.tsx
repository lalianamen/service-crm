"use client";

import { useTranslations } from "next-intl";
import { durations } from "@/domain/schedule";
import { cn } from "@/lib/utils";
import type { Clash } from "@/server/schedule";

/** Usual durations and the one the job already has. */
export const durationsWith = (minutes: string | undefined) =>
  [...new Set([...durations, ...(Number(minutes) ? [Number(minutes)] : [])])].toSorted((a, b) => a - b);

export function ClashWarning({ clashes, saved, className }: { clashes: Clash[]; saved?: boolean; className?: string }) {
  const t = useTranslations("schedule");
  if (!clashes.length) return null;
  const list = clashes.map((c) => t("clashItem", { number: c.number, customer: c.customer, time: c.start.slice(11) })).join("; ");
  return <p role="status" className={cn("rounded-lg bg-warning px-3 py-2 text-warning-foreground", className)}>{t(saved ? "clashSaved" : "clash", { list })}</p>;
}
