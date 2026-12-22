"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import type { ErrorCode, FormState } from "@/server/result";

type FieldName = "name" | "email" | "password" | "newPassword";

export function AuthForm({ action, fields, submit, next, initialError }: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  fields: FieldName[];
  submit: "login" | "signup" | "sendLink" | "setPassword";
  next?: string;
  initialError?: ErrorCode;
}) {
  const t = useTranslations("auth");
  const [state, formAction] = useActionState(action, initialError ? { error: initialError } : {});
  return (
    <form action={formAction} className="grid gap-4">
      {next && <input type="hidden" name="next" value={next} />}
      {fields.includes("name") && (
        <Field id="name" label={t("name")}>
          <Input id="name" name="name" autoComplete="name" required maxLength={200} />
        </Field>
      )}
      {fields.includes("email") && (
        <Field id="email" label={t("email")}>
          <Input id="email" name="email" type="email" autoComplete="email" required maxLength={320} />
        </Field>
      )}
      {fields.includes("password") && (
        <Field id="password" label={t("password")}>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
      )}
      {fields.includes("newPassword") && (
        <Field id="password" label={t("password")} hint={t("passwordHint")}>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
          />
        </Field>
      )}
      <FormMessage state={state} />
      <SubmitButton size="lg">{t(submit)}</SubmitButton>
    </form>
  );
}
