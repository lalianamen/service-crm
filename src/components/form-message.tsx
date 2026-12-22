"use client";

import { useTranslations } from "next-intl";
import type { FormState } from "@/server/result";

export function FormMessage({ state }: { state: FormState }) {
  const t = useTranslations();
  if (state.error)
    return (
      <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-destructive">
        {t(`errors.${state.error}`)}
      </p>
    );
  if (state.notice || state.ok)
    return (
      <p role="status" className="rounded-lg bg-secondary px-3 py-2 text-secondary-foreground">
        {state.notice ? t("auth.checkEmail") : t("common.saved")}
      </p>
    );
  return null;
}
