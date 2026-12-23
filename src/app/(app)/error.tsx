"use client";

import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/panel";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errors");
  return <EmptyState title={t("title")} hint={t("hint")} action={<Button onClick={() => retry()}>{t("retry")}</Button>} />;
}
