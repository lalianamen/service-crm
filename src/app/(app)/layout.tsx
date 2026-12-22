import { getTranslations } from "next-intl/server";
import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CompanySwitcher } from "@/features/shell/company-switcher";
import { BottomNav, SideNav } from "@/features/shell/nav-links";
import { requireCompany } from "@/server/context";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { company, companies } = await requireCompany();
  const t = await getTranslations("nav");
  const manager = company.role !== "technician";
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[15rem_1fr]">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-card focus:p-3">
        {t("skip")}
      </a>
      <aside className="hidden border-r bg-card p-3 md:block">
        <div className="sticky top-3 grid gap-3">
          <CompanySwitcher current={company.id} companies={companies} />
          <SideNav role={company.role} />
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b bg-card/95 px-3 py-2 backdrop-blur md:px-6">
          <div className="min-w-0 max-w-[45%] md:hidden">
            <CompanySwitcher current={company.id} companies={companies} />
          </div>
          {manager && (
            <>
              <form action="/customers" role="search" className="relative min-w-0 flex-1 md:max-w-md">
                <Search className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" aria-hidden />
                <Input name="q" type="search" aria-label={t("search")} placeholder={t("search")} className="pl-10" />
              </form>
              <Link href="/customers/new" className={buttonClass({ className: "ml-auto hidden md:inline-flex" })}>
                <Plus aria-hidden />
                {t("newCustomer")}
              </Link>
            </>
          )}
        </header>
        <main id="content" className="mx-auto w-full max-w-5xl px-4 pt-4 pb-28 md:px-6 md:pt-6 md:pb-12">
          {children}
        </main>
      </div>
      <BottomNav role={company.role} />
    </div>
  );
}
