"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { changePrices } from "@/server/price-actions";

export function ApplyChange({ fields, label }: { fields: Record<string, string>; label: string }) {
  const [state, action] = useActionState(changePrices, {});
  return (
    <form action={action} className="grid justify-items-start gap-3">
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <FormMessage state={state} />
      <SubmitButton size="lg">{label}</SubmitButton>
    </form>
  );
}
