import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { NewCompanyForm } from "@/features/settings/new-company-form";
import { logout } from "@/server/auth-actions";
import { getMyCompanies, getUser } from "@/server/context";

export default async function WelcomePage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if ((await getMyCompanies()).length) redirect("/");
  const t = await getTranslations();
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("welcome.title")}</h1>
      <p className="text-muted-foreground">{t("welcome.hint")}</p>
      <NewCompanyForm requestId={randomUUID()} />
      <p className="text-sm text-muted-foreground">{t("welcome.invited")}</p>
      <form action={logout} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
        <span className="min-w-0 break-words">{t("auth.signedInAs", { email: user.email })}</span>
        <Button type="submit" variant="outline" size="sm">
          {t("auth.logout")}
        </Button>
      </form>
    </>
  );
}
