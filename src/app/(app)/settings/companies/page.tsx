import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { PageHeader, Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { Badge } from "@/components/ui/badge";
import { NewCompanyForm } from "@/features/settings/new-company-form";
import { switchCompany } from "@/server/company-actions";
import { requireCompany } from "@/server/context";

export default async function CompaniesPage() {
  const { company, companies } = await requireCompany();
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={t("settings.companies")} />
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <ul className="divide-y rounded-xl border bg-card">
          {companies.map((c) => (
            <li key={c.id} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2">
              <span className="min-w-0">
                <span className="block font-semibold break-words">{c.name}</span>
                <span className="text-sm text-muted-foreground">{t(`roles.${c.role}`)}</span>
              </span>
              {c.id === company.id ? (
                <Badge variant="secondary">{t("settings.current")}</Badge>
              ) : (
                <form action={switchCompany}>
                  <input type="hidden" name="companyId" value={c.id} />
                  <SubmitButton variant="outline">{t("settings.switch")}</SubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
        <Panel title={t("settings.newCompany")}>
          <NewCompanyForm requestId={randomUUID()} />
        </Panel>
      </div>
    </>
  );
}
