import Link from "next/link";
import { cn } from "@/lib/utils";

/** Tabs that are links: each has its own address. */
export function LinkTabs({ label, tabs }: { label: string; tabs: { href: string; name: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="mb-4 flex gap-1 overflow-x-auto rounded-xl border bg-card p-1">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className={cn(
            "grid min-h-11 flex-1 place-items-center rounded-lg px-3 text-center whitespace-nowrap outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50",
            tab.active && "bg-secondary font-semibold text-secondary-foreground",
          )}
        >
          {tab.name}
        </Link>
      ))}
    </nav>
  );
}
