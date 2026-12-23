import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { formatCents } from "@/domain/money";
import { requireCompany } from "@/server/context";
import { hasLicense } from "@/server/credentials";

export const CSLB_LICENSE = "https://www.cslb.ca.gov/Resources/PressReleases/2024/AB2622.FINAL.pdf";

/** A reminder, never a lock: no license number, and the sum reaches the limit from the settings. */
export async function LicenseWarning({ total, issuer }: { total: number; issuer: string }) {
  const { company } = await requireCompany();
  if (company.industry === "shop" || !company.warn_limit_cents || total < company.warn_limit_cents || (await hasLicense(issuer))) return null;
  const t = await getTranslations("warnings");
  return (
    <p className="rounded-xl bg-warning p-4 text-warning-foreground print:hidden">
      {t("license", { sum: formatCents(company.warn_limit_cents) })}{" "}
      <Link href="/settings/licenses" className="underline underline-offset-4">{t("addLicense")}</Link>{" · "}
      <a href={CSLB_LICENSE} target="_blank" rel="noreferrer" className="underline underline-offset-4">{t("source")}</a>
    </p>
  );
}

/** The largest deposit California allows for home improvement: 10% of the price or $1,000, whichever is less. */
export async function depositLimit(total: number) {
  const { company } = await requireCompany();
  return company.industry === "shop" || !company.warn_limit_cents ? null : Math.min(Math.floor(total / 10), 100_000);
}
