"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ClipboardCheck, ClipboardList, FileText, Menu, Plus, UserPlus } from "lucide-react";
import { useState, type ReactElement } from "react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Role } from "@/server/context";
import { isActive, isSoon, navFor } from "./nav";

function List({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  return (
    <ul className="grid gap-0.5">
      {navFor(role).map(({ key, href, icon: Icon, stage }) => {
        const active = isActive(href, pathname);
        return (
          <li key={key}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-lg px-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50",
                active && "bg-secondary font-semibold text-secondary-foreground",
                stage && !active && "text-muted-foreground",
              )}
            >
              <Icon className="size-5" aria-hidden />
              {t(key)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function SideNav({ role }: { role: Role }) {
  const t = useTranslations("nav");
  return (
    <nav aria-label={t("main")}>
      <List role={role} />
    </nav>
  );
}

const creatable = [
  { key: "doneJob", href: "/jobs/new?done=1", icon: ClipboardCheck },
  { key: "newJob", href: "/jobs/new", icon: ClipboardList },
  { key: "newEstimate", href: "/estimates/new", icon: FileText },
  { key: "newCustomer", href: "/customers/new", icon: UserPlus },
] as const;

/** What can be made, from any ready section. The trigger is a button of the header or a tab of the phone menu. */
function CreateMenu({ trigger }: { trigger: ReactElement }) {
  const t = useTranslations("nav");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="end" className="w-64">
        {creatable.map(({ key, href, icon: Icon }) => (
          <DropdownMenuItem key={key} className="min-h-12 gap-3 px-3 text-base" render={<Link href={href} />}>
            <Icon className="size-5" aria-hidden />
            {t(key)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The button in the header of a computer. */
export function CreateButton() {
  const t = useTranslations("nav");
  if (isSoon(usePathname())) return null;
  return (
    <CreateMenu
      trigger={
        <Button className="ml-auto hidden md:inline-flex">
          <Plus aria-hidden />
          {t("create")}
        </Button>
      }
    />
  );
}

export function BottomNav({ role }: { role: Role }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const manager = role !== "technician";
  const tabs = navFor(role).filter((i) => (manager ? ["home", "customers", "jobs"] : ["home", "jobs"]).includes(i.key));
  const tab = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50";
  return (
    <nav
      aria-label={t("main")}
      className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-card pb-[max(env(safe-area-inset-bottom),var(--host-badge))] md:hidden print:hidden"
    >
      {tabs.map(({ key, href, icon: Icon }) => (
        <Link
          key={key}
          href={href}
          aria-current={isActive(href, pathname) ? "page" : undefined}
          className={cn(tab, isActive(href, pathname) ? "font-semibold text-primary" : "text-muted-foreground")}
        >
          <Icon className="size-6" aria-hidden />
          {t(key)}
        </Link>
      ))}
      {manager && !isSoon(pathname) && (
        <CreateMenu
          trigger={
            <button type="button" className={cn(tab, "text-foreground")}>
              <span className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground">
                <Plus className="size-5" aria-hidden />
              </span>
              {t("create")}
            </button>
          }
        />
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger className={cn(tab, "text-muted-foreground")}>
          <Menu className="size-6" aria-hidden />
          {t("more")}
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>{t("main")}</DialogTitle>
          <List role={role} onNavigate={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </nav>
  );
}
