"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { acceptInvitation } from "@/server/company-actions";

export function AcceptForm({ token }: { token: string }) {
  const t = useTranslations("invite");
  const [state, action] = useActionState(acceptInvitation, {});
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <SubmitButton size="lg">{t("accept")}</SubmitButton>
    </form>
  );
}
