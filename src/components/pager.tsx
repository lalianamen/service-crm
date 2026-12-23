import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";

/** Previous and next page of a list whose filters live in the address. */
export async function Pager({ path, query, page, pages }: {
  path: string;
  query: Record<string, string | number | undefined>;
  page: number;
  pages: number;
}) {
  if (pages <= 1) return null;
  const t = await getTranslations();
  const href = (to: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...query, page: to > 1 ? to : "" })) if (value) params.set(key, String(value));
    return `${path}?${params}`;
  };
  const label = t("customers.page", { page, pages });
  return (
    <nav className="mt-4 flex items-center justify-between gap-3" aria-label={label}>
      {page > 1 ? <Link href={href(page - 1)} className={buttonClass({ variant: "outline" })}>{t("common.prev")}</Link> : <span />}
      <span className="text-sm text-muted-foreground">{label}</span>
      {page < pages ? <Link href={href(page + 1)} className={buttonClass({ variant: "outline" })}>{t("common.next")}</Link> : <span />}
    </nav>
  );
}
