import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronRight, Plus } from "lucide-react";
import { PageHeader, Panel } from "@/components/panel";
import { buttonClass } from "@/components/ui/button";
import { companyKinds } from "@/schemas/credential";
import { getCredentials } from "@/server/credentials";

export async function generateMetadata() {
  return { title: (await getTranslations("credentials"))("title") };
}

/** Licenses, insurance and bonds of each company, certificates of each person. */
export default async function LicensesPage() {
  const [{ owners, today, soon }, t, format] = await Promise.all([getCredentials(), getTranslations("credentials"), getFormatter()]);
  const day = (iso: string) => format.dateTime(new Date(`${iso}T00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <>
      <PageHeader title={t("title")} />
      <p className="mb-4 text-muted-foreground">{t("hint")}</p>
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        {owners.map((o) => (
          <Panel key={o.id} title={o.name}>
            {o.credentials.length > 0 && (
              <ul className="mb-4 divide-y rounded-lg border">
                {o.credentials.map((c) => {
                  const end = c.expires_on;
                  return (
                    <li key={c.id}>
                      <Link href={`/settings/licenses/${c.id}`} className="flex min-h-14 items-center gap-3 px-3 py-2 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50">
                        <span className="min-w-0 flex-1 break-words">
                          <span className="block font-semibold">{c.name || t(`kinds.${c.kind}`)}</span>
                          <span className="block text-sm text-muted-foreground">{[c.class, c.paper_number && `№${c.paper_number}`, c.provider].filter(Boolean).join(", ")}</span>
                          {end && <span className={`block text-sm ${end < today ? "text-destructive" : end <= soon ? "font-semibold" : "text-muted-foreground"}`}>{t(end < today ? "ended" : "until", { date: day(end) })}</span>}
                          {c.show_customer && <span className="block text-sm text-muted-foreground">{t("shown")}</span>}
                        </span>
                        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              {(o.person ? (["certificate"] as const) : companyKinds).map((kind) => (
                <Link key={kind} href={`/settings/licenses/new?kind=${kind}&for=${o.id}`} className={buttonClass({ variant: "outline" })} aria-label={`${t(`add.${kind}`)}: ${o.name}`}>
                  <Plus aria-hidden />{t(`kinds.${kind}`)}
                </Link>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </>
  );
}
