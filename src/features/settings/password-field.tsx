"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { Input } from "@/components/ui/input";

export function PasswordField({ id }: { id: string }) {
  const t = useTranslations("security");
  return (
    <Field id={id} label={t("password")}>
      <Input id={id} name="password" type="password" autoComplete="current-password" required />
    </Field>
  );
}
