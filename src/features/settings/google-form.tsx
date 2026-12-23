"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { GoogleMark } from "@/features/auth/google-button";
import { connectGoogle, disconnectGoogle } from "@/server/auth-actions";
import type { ErrorCode } from "@/server/result";
import { PasswordField } from "./password-field";

export function GoogleForm({ connected, error }: { connected: boolean; error: ErrorCode | null }) {
  const t = useTranslations("security");
  const [state, action, pending] = useActionState(connected ? disconnectGoogle : connectGoogle, error ? { error } : {});
  return (
    <form action={action} className="grid gap-4">
      {connected && (
        <p role="status" className="rounded-lg bg-secondary px-3 py-2 text-secondary-foreground">
          {t("googleOn")}
        </p>
      )}
      <p className="text-muted-foreground">{t(connected ? "googleOnHint" : "googleOffHint")}</p>
      <PasswordField id="google-password" />
      {!pending && <FormMessage state={state} />}
      <SubmitButton variant="outline">
        {!connected && <GoogleMark />}
        {t(connected ? "googleDisconnect" : "googleConnect")}
      </SubmitButton>
    </form>
  );
}
