"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { answerEstimate } from "@/server/estimate-actions";
import type { ErrorCode } from "@/server/result";

const errors: Partial<Record<ErrorCode, string>> = {
  name_required: "Please type your name.",
  already_answered: "This estimate already has an answer. Refresh the page to see it.",
  estimate_expired: "This estimate has expired. Please ask for a new one.",
  estimate_changed: "The estimate has just been updated. Refresh the page to see the new version.",
  not_found: "This link no longer works. Please ask for a new one.",
};

/** Approves one option or declines the whole estimate. First the press, then the name, so nothing is approved by accident. */
export function AnswerForm({ token, version, option, label }: { token: string; version: number; option: string; label: string }) {
  const [state, action, pending] = useActionState(answerEstimate, {});
  const [open, setOpen] = useState(false);
  const id = useId();
  const approve = option !== "";
  if (!open)
    return (
      <Button type="button" size="lg" variant={approve ? "default" : "outline"} className={approve ? "mt-4 w-full print:hidden" : "w-full"} onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  return (
    <form action={action} className="mt-4 grid gap-3 rounded-xl border bg-card p-4 text-foreground print:hidden">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="option" value={option} />
      <label htmlFor={id} className="text-sm font-medium">Your full name</label>
      <Input id={id} name="name" required minLength={2} maxLength={200} autoComplete="name" autoFocus />
      {approve && <p className="text-sm text-muted-foreground">By approving you agree to the work, the prices and the terms of this estimate.</p>}
      {state.error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-destructive">{errors[state.error] ?? "It did not work. Please try again."}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={pending} variant={approve ? "default" : "destructive"}>{pending ? "Sending…" : approve ? "Yes, approve" : "Yes, decline"}</Button>
        <Button type="button" size="lg" variant="outline" onClick={() => setOpen(false)}>Back</Button>
      </div>
    </form>
  );
}
