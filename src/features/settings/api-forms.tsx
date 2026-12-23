"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { webhookEvents } from "@/domain/webhooks";
import { addWebhook, createApiKey } from "@/server/api-key-actions";
import type en from "../../../messages/en.json";

/** Something to paste into another program. */
export function CopyField({ value, label }: { value: string; label: string }) {
  const t = useTranslations("common");
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <Input readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} className="font-mono text-sm" />
      <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); }}>{copied ? t("copied") : t("copy")}</Button>
    </div>
  );
}

export function ApiKeyForm() {
  const t = useTranslations();
  const [state, action] = useActionState(createApiKey, {});
  if (state.key)
    return (
      <div role="status" className="grid gap-2 rounded-lg bg-secondary p-3 text-secondary-foreground">
        <p className="font-semibold">{t("api.keyReady")}</p>
        <CopyField value={state.key} label={t("api.key")} />
      </div>
    );
  return (
    <form action={action} className="grid gap-4">
      <Field id="key-name" label={t("api.keyName")} hint={t("api.keyNameHint")}><Input id="key-name" name="name" required maxLength={60} autoComplete="off" /></Field>
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-medium">{t("api.access")}</legend>
        {(["read", "write"] as const).map((access) => (
          <label key={access} className="flex min-h-11 items-center gap-3">
            <input type="radio" name="access" value={access} defaultChecked={access === "read"} className="size-5 accent-primary" />{t(`api.${access}`)}
          </label>
        ))}
      </fieldset>
      {state.error && <FormMessage state={state} />}
      <SubmitButton className="justify-self-start">{t("api.createKey")}</SubmitButton>
    </form>
  );
}

export function WebhookForm() {
  const t = useTranslations();
  const [state, action] = useActionState(addWebhook, {});
  return (
    <form action={action} className="grid gap-4">
      <Field id="hook-url" label={t("api.hookUrl")} hint={t("api.hookUrlHint")}><Input id="hook-url" name="url" type="url" required placeholder="https://" autoComplete="off" /></Field>
      <fieldset className="grid gap-x-4 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">{t("api.events")}</legend>
        {webhookEvents.map((event) => (
          <label key={event} className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="events" value={event} defaultChecked={event === "lead.created"} className="size-5 accent-primary" />
            {t(`api.event.${event.replace(".", "_") as keyof typeof en.api.event}`)}
          </label>
        ))}
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">{t("api.addHook")}</SubmitButton>
    </form>
  );
}
