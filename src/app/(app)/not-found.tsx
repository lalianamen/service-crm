import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/panel";
import { buttonClass } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations();
  return (
    <EmptyState
      title={t("errors.notFoundTitle")}
      hint={t("errors.notFoundHint")}
      action={<Link href="/" className={buttonClass()}>{t("invite.home")}</Link>}
    />
  );
}
