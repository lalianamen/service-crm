"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/server/result";

type FieldName = "name" | "email" | "password" | "newPassword" | "repeatPassword" | "code";

export function AuthForm({ action, fields, submit, next, hidden, username }: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  fields: FieldName[];
  submit: "login" | "signup" | "sendLink" | "setPassword";
  next?: string;
  hidden?: Record<string, string>;
  /** Tells the password manager of the phone whose password this is. */
  username?: string;
}) {
  const t = useTranslations("auth");
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="grid gap-4">
      {next && <input type="hidden" name="next" value={next} />}
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {username && <input type="email" name="username" autoComplete="username" value={username} readOnly hidden />}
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
            maxLength={128}
          />
        </Field>
      )}
      {fields.includes("repeatPassword") && (
        <Field id="repeat-password" label={t("repeatPassword")}>
          <Input id="repeat-password" name="repeatPassword" type="password" autoComplete="new-password" required maxLength={128} />
        </Field>
      )}
      {fields.includes("code") && (
        <>
          <Field id="code" label={t("code")} hint={t("codeHint")}>
            <Input id="code" name="code" autoComplete="one-time-code" autoCapitalize="none" autoFocus required maxLength={40} />
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="trustDevice" className="size-5 accent-primary" />
            {t("trustDevice")}
          </label>
        </>
      )}
      <FormMessage state={state} />
      <SubmitButton size="lg">{t(submit)}</SubmitButton>
    </form>
  );
}
