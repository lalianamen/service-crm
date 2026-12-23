"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { parentOf } from "./parent";

/** Filters and page of each list as they were left, so that "Back" returns to the same list. */
const left = new Map<string, string>();

function useParent() {
  const pathname = usePathname();
  const query = useSearchParams();
  const search = query.toString();
  useEffect(() => {
    left.set(pathname, search);
  }, [pathname, search]);
  const parent = parentOf(pathname, query);
  if (!parent || parent.includes("?")) return parent;
  const kept = left.get(parent);
  return kept ? `${parent}?${kept}` : parent;
}

/** One level up, in the same place of every page. */
export function BackLink() {
  const t = useTranslations("common");
  const href = useParent();
  if (!href) return null;
  return (
    <Link
      href={href}
      className="order-last -mx-1 -mb-2 flex min-h-11 basis-full items-center gap-2 rounded-lg px-1 font-medium text-primary outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 md:order-first md:mx-0 md:mb-0 md:basis-auto md:border md:bg-card md:px-3"
    >
      <ArrowLeft className="size-5" aria-hidden />
      {t("back")}
    </Link>
  );
}

/** "Cancel" of a form leads where "Back" does. */
export function CancelLink({ children }: { children: ReactNode }) {
  return <Link href={useParent() ?? "/"} className={buttonClass({ variant: "outline", size: "lg" })}>{children}</Link>;
}
