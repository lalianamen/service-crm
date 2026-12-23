"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/server/result";

/** One name and a button: saves something that is already on the screen under this name. */
export function NameForm({ label, submit, initial = "", max, fields, action }: {
  label: string;
  submit: string;
  initial?: string;
  max: number;
  fields: Record<string, string>;
  action: (state: FormState, form: FormData) => Promise<FormState>;
}) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="grid gap-2">
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className="flex gap-2">
        <Input name="name" required maxLength={max} defaultValue={initial} aria-label={label} placeholder={label} autoComplete="off" />
        <SubmitButton variant="secondary">{submit}</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
