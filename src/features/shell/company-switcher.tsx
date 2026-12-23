"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { switchCompany } from "@/server/company-actions";

export function CompanySwitcher({ current, companies }: {
  current: string;
  companies: { id: string; name: string }[];
}) {
  const t = useTranslations("nav");
  const router = useRouter();
  const [pending, start] = useTransition();
  const name = companies.find((c) => c.id === current)?.name;
  const choose = (id: string) =>
    start(async () => {
      const form = new FormData();
      form.set("companyId", id);
      await switchCompany(form);
    });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t("switchCompany")}: ${name}`}
        className={cn(
          "flex min-h-11 max-w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left font-semibold outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 md:w-full",
          pending && "opacity-60",
        )}
      >
        <span className="truncate">{name}</span>
        <ChevronsUpDown className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {companies.map((c) => (
          <DropdownMenuItem key={c.id} className="min-h-11 text-base" onClick={() => c.id !== current && choose(c.id)}>
            <span className="truncate">{c.name}</span>
            {c.id === current && <Check className="ml-auto" aria-hidden />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-11 text-base" onClick={() => router.push("/settings/companies")}>
          <Plus aria-hidden />
          {t("addCompany")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
