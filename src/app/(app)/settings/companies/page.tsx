import { randomUUID } from "node:crypto";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Pencil } from "lucide-react";
import { PageHeader, Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui/button";
import { NewCompanyForm } from "@/features/settings/new-company-form";
import { NewIssuerForm } from "@/features/settings/new-issuer-form";
import { switchCompany } from "@/server/company-actions";
import { requireCompany } from "@/server/context";
import { getLogo } from "@/server/documents";

/** Companies over one base first; companies with customers of their own are a rarer case below. */
export default async function CompaniesPage() {
  const { company, companies, db } = await requireCompany();
  const t = await getTranslations();
  const issuers = await db(async (q) => {
    const rows = await q
      .selectFrom("companies")
      .select(["id", "name", "logo_id", "phone"])
      .where((e) => e.or([e("id", "=", company.id), e("base_id", "=", company.id)]))
      .orderBy((e) => e("base_id", "is not", null))
      .orderBy("created_at")
      .execute();
    const found = [];
    for (const row of rows) found.push({ ...row, logo: await getLogo(q, row.logo_id) });
    return found;
  });
  const owner = company.role === "owner";
  const apart = companies.filter((c) => c.id !== company.id);
  return (
    <>
      <PageHeader title={t("settings.companies")} />
      <p className="mb-4 text-muted-foreground">{t("settings.companiesText")}</p>
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <ul className="divide-y rounded-xl border bg-card">
          {issuers.map((c) => (
            <li key={c.id} className="flex min-h-20 items-center gap-3 px-4 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- the picture is inside the page already */}
              {c.logo && <img src={`data:image/png;base64,${c.logo}`} alt="" className="size-14 shrink-0 rounded-lg border bg-white object-contain p-1" />}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold break-words">{c.name}</span>
                {!c.logo && <span className="text-sm text-muted-foreground">{t("settings.noLogo")}</span>}
              </span>
              {owner && <Link href={`/settings/company?id=${c.id}`} aria-label={`${t("common.edit")}: ${c.name}`} className={buttonClass({ variant: "outline" })}><Pencil aria-hidden />{t("common.edit")}</Link>}
            </li>
          ))}
        </ul>
        {owner && <Panel title={t("settings.newCompany")}><NewIssuerForm requestId={randomUUID()} /></Panel>}
      </div>
      <details className="mt-4 rounded-xl border bg-card p-4" open={apart.length > 0}>
        <summary className="min-h-11 cursor-pointer content-center font-semibold">{t("settings.apart")}</summary>
        <p className="mb-4 text-muted-foreground">{t("settings.apartHint")}</p>
        {apart.length > 0 && (
          <ul className="mb-4 divide-y rounded-lg border">
            {apart.map((c) => (
              <li key={c.id} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2">
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{c.name}</span>
                  <span className="text-sm text-muted-foreground">{t(`roles.${c.role}`)}</span>
                </span>
                <form action={switchCompany}>
                  <input type="hidden" name="companyId" value={c.id} />
                  <SubmitButton variant="outline">{t("settings.switch")}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
        <NewCompanyForm requestId={randomUUID()} />
      </details>
    </>
  );
}
