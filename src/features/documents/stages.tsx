import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type Made = { id: string; number: number } | null;

/** One document on its way: estimate, job, invoice. The same line stands on the pages of all three. */
export async function Stages({ estimate, job, invoice, at }: { estimate: Made; job: Made; invoice: Made; at: "estimate" | "job" | "invoice" }) {
  const t = await getTranslations("blocks");
  const stages = [["estimate", "estimates", estimate], ["job", "jobs", job], ["invoice", "invoices", invoice]] as const;
  // a job may start without an estimate; then there is nothing to say about it
  const shown = stages.filter(([key, , made]) => key !== "estimate" || made);
  return (
    <nav aria-label={t("stages")} className="mb-4 flex items-center gap-1 overflow-x-auto rounded-xl border bg-card p-1 print:hidden">
      {shown.map(([key, path, made], n) => {
        const text = (
          <>
            <span className="block text-sm leading-tight whitespace-nowrap">{t(key)}</span>
            <span className="block text-sm leading-tight tabular-nums">{made ? `№${made.number}` : t("notYet")}</span>
          </>
        );
        const box = "grid min-h-12 flex-1 content-center rounded-lg px-2 text-center";
        return (
          <div key={key} className="contents">
            {n > 0 && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
            {made && key !== at ? (
              <Link href={`/${path}/${made.id}`} className={cn(box, "text-primary outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50")}>{text}</Link>
            ) : (
              <span aria-current={key === at ? "step" : undefined} className={cn(box, key === at ? "bg-secondary font-semibold text-secondary-foreground" : "text-muted-foreground")}>{text}</span>
            )}
          </div>
        );
      })}
    </nav>
  );
}
