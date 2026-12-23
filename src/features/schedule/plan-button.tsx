"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CalendarClock } from "lucide-react";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { USUAL_MINUTES } from "@/domain/schedule";
import { planJob, type PlanResult } from "@/server/schedule-actions";
import { ClashWarning, durationsWith } from "./clash-warning";

/** The way to plan a visit on a phone, and without a mouse. */
export function PlanButton({ id, name, start, minutes = USUAL_MINUTES, suggested }: { id: string; name: string; start: string; minutes?: number; suggested?: string }) {
  const t = useTranslations("schedule");
  const common = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<PlanResult>();
  const [pending, run] = useTransition();
  const save = (at: string, long: number) =>
    run(async () => {
      const answer = await planJob({ id, start: at, minutes: long }).catch(() => ({ error: "unknown" as const }));
      setResult(answer);
      if ("ok" in answer && !answer.clashes.length) setOpen(false);
    });
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setResult(undefined); }}>
      <DialogTrigger render={<Button variant="outline" size="sm" className="min-h-11" />}>
        <CalendarClock aria-hidden />
        {t(start ? "move" : "plan")}
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-8 break-words">{t("planTitle", { name })}</DialogTitle>
        <form
          className="grid gap-4 text-base"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            save(String(form.get("start")), Number(form.get("minutes")));
          }}
        >
          <Field id={`start-${id}`} label={t("start")}>
            <Input id={`start-${id}`} name="start" type="datetime-local" defaultValue={start || suggested} required />
          </Field>
          <Field id={`minutes-${id}`} label={t("duration")}>
            <NativeSelect id={`minutes-${id}`} name="minutes" className="w-full" defaultValue={minutes}>
              {durationsWith(String(minutes)).map((m) => <Option key={m} value={m}>{t("minutes", { hours: Math.floor(m / 60), minutes: m % 60 })}</Option>)}
            </NativeSelect>
          </Field>
          {result && "error" in result && <FormMessage state={result} />}
          {result && "ok" in result && <ClashWarning clashes={result.clashes} saved />}
          <div className="grid gap-2">
            <Button type="submit" size="lg" disabled={pending}>{pending ? common("saving") : common("save")}</Button>
            {start && <Button type="button" variant="ghost" disabled={pending} onClick={() => save("", minutes)}>{t("remove")}</Button>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
