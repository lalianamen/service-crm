import {
  BarChart3, CalendarDays, ClipboardList, FileText, Home, Inbox, Receipt, Settings, Tags, Users, type LucideIcon,
} from "lucide-react";
import type { Role } from "@/server/context";

type Item = {
  key: "home" | "leads" | "schedule" | "customers" | "estimates" | "jobs" | "invoices" | "priceBook" | "reports" | "settings";
  href: string;
  icon: LucideIcon;
  technician?: true;
};

export const navItems: Item[] = [
  { key: "home", href: "/", icon: Home, technician: true },
  { key: "leads", href: "/leads", icon: Inbox },
  { key: "schedule", href: "/schedule", icon: CalendarDays, technician: true },
  { key: "customers", href: "/customers", icon: Users },
  { key: "estimates", href: "/estimates", icon: FileText },
  { key: "jobs", href: "/jobs", icon: ClipboardList, technician: true },
  { key: "invoices", href: "/invoices", icon: Receipt },
  { key: "priceBook", href: "/price-book", icon: Tags },
  { key: "reports", href: "/reports", icon: BarChart3 },
  { key: "settings", href: "/settings", icon: Settings, technician: true },
];

export function navFor(role: Role) {
  return role === "technician" ? navItems.filter((i) => i.technician) : navItems;
}

export function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
