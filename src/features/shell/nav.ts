import {
  BarChart3, CalendarDays, ClipboardList, FileText, Home, Receipt, Settings, Tags, Users, type LucideIcon,
} from "lucide-react";
import type { Role } from "@/server/context";

type Item = {
  key: "home" | "schedule" | "customers" | "estimates" | "jobs" | "invoices" | "priceBook" | "reports" | "settings";
  href: string;
  icon: LucideIcon;
  technician?: true;
  /** Stage that builds the section; unset when it works already. */
  stage?: number;
};

export const navItems: Item[] = [
  { key: "home", href: "/", icon: Home, technician: true },
  { key: "schedule", href: "/schedule", icon: CalendarDays, technician: true, stage: 6 },
  { key: "customers", href: "/customers", icon: Users },
  { key: "estimates", href: "/estimates", icon: FileText, stage: 4 },
  { key: "jobs", href: "/jobs", icon: ClipboardList, technician: true, stage: 2 },
  { key: "invoices", href: "/invoices", icon: Receipt, stage: 3 },
  { key: "priceBook", href: "/price-book", icon: Tags, stage: 2 },
  { key: "reports", href: "/reports", icon: BarChart3, stage: 6 },
  { key: "settings", href: "/settings", icon: Settings, technician: true },
];

export function navFor(role: Role) {
  return role === "technician" ? navItems.filter((i) => i.technician) : navItems;
}

/** A section that a later stage builds. "New customer" there would look like the way to make an estimate or a job. */
export function isSoon(pathname: string) {
  return navItems.some((i) => i.stage && isActive(i.href, pathname));
}

export function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
