import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { PageHeader, Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { LocaleSwitch } from "@/features/shell/locale-switch";
import { logout } from "@/server/auth-actions";
import { requireCompany } from "@/server/context";

export async function generateMetadata() {
  return { title: (await getTranslations("settings"))("title") };
}

export default async function SettingsPage() {
  const { company, user } = await requireCompany();
  const t = await getTranslations();
  const links = [
    ...(company.role === "owner"
      ? ([
          ["/settings/company", "company", "companyHint"],
          ["/settings/team", "team", "teamHint"],
          ["/settings/api", "api", "apiHint"],
          ["/settings/phone", "telephony", "telephonyHint"],
          ["/settings/import", "import", "importHint"],
          ["/settings/backup", "backup", "backupHint"],
        ] as const)
      : []),
    ...(company.role === "technician" ? [] : [["/settings/licenses", "licenses", "licensesHint"] as const]),
    ["/settings/companies", "companies", "companiesHint"] as const,
    ["/settings/security", "security", user.twoFactor ? "securityOn" : "securityOff"] as const,
  ];
  return (
    <>
      <PageHeader title={t("settings.title")} />
      <div className="grid gap-4">
        <ul className="divide-y rounded-xl border bg-card">
          {links.map(([href, title, hint]) => (
            <li key={href}>
              <Link href={href} className="flex min-h-16 items-center gap-3 px-4 py-2 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="grid">
                  <span className="font-semibold">{t(`settings.${title}`)}</span>
                  <span className="text-sm text-muted-foreground">{t(`settings.${hint}`)}</span>
                </span>
                <ChevronRight className="ml-auto size-5 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <Panel title={t("settings.account")}>
          <div className="grid gap-4">
            <p className="break-words">
              {user.name && <span className="block font-semibold">{user.name}</span>}
              {user.email}
              <span className="block text-sm text-muted-foreground">{t(`roles.${company.role}`)}, {company.name}</span>
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <LocaleSwitch />
              <form action={logout}>
                <Button type="submit" variant="outline">
                  {t("auth.logout")}
                </Button>
              </form>
            </div>
          </div>
        </Panel>
      </div>
    </>
  );
}
