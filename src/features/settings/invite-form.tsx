"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createInvitation } from "@/server/company-actions";

export function InviteForm() {
  const t = useTranslations();
  const [state, action] = useActionState(createInvitation, {});
  const [copied, setCopied] = useState<string>();
  return (
    <form action={action} className="grid gap-4">
      <p className="text-muted-foreground">{t("team.inviteHint")}</p>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-sm font-medium">{t("team.role")}</legend>
        {(["office", "technician"] as const).map((role) => (
          <label key={role} className="flex cursor-pointer gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            <input type="radio" name="role" value={role} defaultChecked={role === "technician"} className="mt-1 size-5 shrink-0 accent-primary" />
            <span>
              <span className="block font-semibold">{t(`roles.${role}`)}</span>
              <span className="text-sm text-muted-foreground">{t(`roleHints.${role}`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field id="label" label={`${t("team.label")} (${t("common.optional")})`} hint={t("team.labelHint")}>
        <Input id="label" name="label" maxLength={100} />
      </Field>
      {state.link ? (
        <div role="status" className="grid gap-2 rounded-lg bg-secondary p-3 text-secondary-foreground">
          <p>{t("team.linkReady")}</p>
          <div className="flex gap-2">
            <Input readOnly value={state.link} aria-label={t("team.linkReady")} onFocus={(e) => e.target.select()} />
            <Button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(state.link!);
                setCopied(state.link);
              }}
            >
              {copied === state.link ? t("common.copied") : t("common.copy")}
            </Button>
          </div>
        </div>
      ) : (
        <FormMessage state={state} />
      )}
      <SubmitButton>{t("team.create")}</SubmitButton>
    </form>
  );
}
