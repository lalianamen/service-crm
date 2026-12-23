import { getLocale, getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import { setLocale } from "@/server/company-actions";

export async function LocaleSwitch() {
  const locale = await getLocale();
  const t = await getTranslations("common");
  return (
    <form action={setLocale} role="group" aria-label={t("language")} className="inline-flex rounded-lg border bg-card p-0.5">
      {(["ru", "en"] as const).map((l) => (
        <button
          key={l}
          name="locale"
          value={l}
          lang={l}
          aria-pressed={l === locale}
          className={cn(
            "min-h-10 rounded-md px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            l === locale ? "bg-secondary font-semibold text-secondary-foreground" : "text-muted-foreground",
          )}
        >
          {l === "ru" ? "Русский" : "English"}
        </button>
      ))}
    </form>
  );
}
