import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StepState = "done" | "next" | "todo";

/** The round mark of a step with its name and a line about it below. */
export function StepFace({ icon: Icon, name, note, state }: { icon: LucideIcon; name: string; note?: ReactNode; state: StepState }) {
  return (
    <>
      <span className={cn("relative z-10 grid size-11 place-items-center rounded-full border-2 bg-card transition-colors", {
        "border-primary bg-primary text-primary-foreground": state === "done",
        "border-primary text-primary ring-4 ring-secondary": state === "next",
        "text-muted-foreground": state === "todo",
      })}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span className={cn("mt-1.5 block text-xs leading-tight font-semibold sm:text-sm", state === "todo" && "font-normal text-muted-foreground")}>{name}</span>
      {note && <span className="block text-xs leading-tight font-normal text-muted-foreground">{note}</span>}
    </>
  );
}

export const stepBox = "relative flex w-full flex-col items-center rounded-lg px-0.5 py-1 text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function StepRow({ label, children }: { label: string; children: ReactNode }) {
  return <nav aria-label={label}><ol className="flex items-start">{children}</ol></nav>;
}

/** One place in the row, with the line that joins it to the one before. */
export function StepPlace({ children, current }: { children: ReactNode; current?: boolean }) {
  return (
    <li aria-current={current ? "step" : undefined} className="relative min-w-0 flex-1 before:absolute before:top-[1.6rem] before:right-1/2 before:h-0.5 before:w-full before:bg-border first:before:hidden">
      {children}
    </li>
  );
}

export function Step({ href, current, ...face }: Parameters<typeof StepFace>[0] & { href?: string; current?: boolean }) {
  const inside = <StepFace {...face} />;
  return (
    <StepPlace current={current}>
      {href ? <Link href={href} className={cn(stepBox, "hover:text-primary")}>{inside}</Link> : <span className={stepBox}>{inside}</span>}
    </StepPlace>
  );
}
