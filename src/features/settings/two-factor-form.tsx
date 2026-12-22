"use client";

import Image from "next/image";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { confirmTwoFactor, disableTwoFactor, startTwoFactor } from "@/server/auth-actions";

function PasswordField() {
  const t = useTranslations("security");
  return (
    <Field id="password" label={t("password")}>
      <Input id="password" name="password" type="password" autoComplete="current-password" required />
    </Field>
  );
}

export function TwoFactorSetup() {
  const t = useTranslations("security");
  const [start, startAction] = useActionState(startTwoFactor, {});
  const [confirm, confirmAction] = useActionState(confirmTwoFactor, {});
  if (!start.setup)
    return (
      <form action={startAction} className="grid gap-4">
        <p className="text-muted-foreground">{t("offHint")}</p>
        <PasswordField />
        <FormMessage state={start} />
        <SubmitButton>{t("start")}</SubmitButton>
      </form>
    );
  const { qr, secret, backupCodes } = start.setup;
  return (
    <form action={confirmAction} className="grid gap-5">
      <div className="grid gap-2">
        <h3 className="font-semibold">{t("step1")}</h3>
        <p className="text-muted-foreground">{t("step1Hint")}</p>
        <Image src={qr} alt={t("qrAlt")} width={220} height={220} unoptimized className="rounded-lg border bg-white" />
        <p className="text-sm text-muted-foreground">
          {t("manual")} <code className="block break-all text-foreground select-all">{secret}</code>
        </p>
      </div>
      <div className="grid gap-2">
        <h3 className="font-semibold">{t("step2")}</h3>
        <p className="text-muted-foreground">{t("step2Hint")}</p>
        <ul aria-label={t("step2")} className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg bg-muted p-3 font-mono">
          {backupCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
      </div>
      <div className="grid gap-3">
        <h3 className="font-semibold">{t("step3")}</h3>
        <Field id="code" label={t("code")}>
          <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={8} />
        </Field>
        <FormMessage state={confirm} />
        <SubmitButton>{t("confirm")}</SubmitButton>
      </div>
    </form>
  );
}

export function TwoFactorDisable() {
  const t = useTranslations("security");
  const [state, action] = useActionState(disableTwoFactor, {});
  return (
    <form action={action} className="grid gap-4">
      <p role="status" className="rounded-lg bg-secondary px-3 py-2 text-secondary-foreground">
        {t("on")}
      </p>
      <p className="text-muted-foreground">{t("onHint")}</p>
      <PasswordField />
      <FormMessage state={state} />
      <SubmitButton variant="outline">{t("disable")}</SubmitButton>
    </form>
  );
}
