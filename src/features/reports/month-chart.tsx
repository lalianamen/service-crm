import { getFormatter, getTranslations } from "next-intl/server";
import { formatCents } from "@/domain/money";
import type { DayFormat } from "@/domain/schedule";
import type { Reports } from "@/server/reports";

/** Checked for color blindness and contrast on white. A series keeps its color. */
const COLORS = { billed: "#d2701a", received: "#0f7f9e" };

/** A round top of the scale, not lower than the tallest bar. */
function topOf(cents: number) {
  const dollars = Math.max(cents / 100, 1);
  const power = 10 ** Math.floor(Math.log10(dollars));
  return [1, 2, 4, 5, 8, 10].map((x) => x * power).find((x) => x >= dollars)! * 100;
}

export async function MonthChart({ months }: { months: Reports["months"] }) {
  const t = await getTranslations("reports");
  const format = await getFormatter();
  const top = topOf(Math.max(...months.map((m) => Math.max(m.billed, m.received)), 0));
  const name = (month: string, options: DayFormat) => format.dateTime(new Date(`${month}-01T00:00Z`), { ...options, timeZone: "UTC" });
  const height = (cents: number) => `${(Math.max(cents, 0) / top) * 100}%`;
  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap gap-4 text-sm">
        {(["billed", "received"] as const).map((key) => (
          <span key={key} className="flex items-center gap-2"><span className="size-3 rounded-sm" style={{ background: COLORS[key] }} aria-hidden />{t(key)}</span>
        ))}
      </figcaption>
      <div className="overflow-x-auto pt-24 -mt-20">
        <div className="relative ml-14 h-48 border-b" style={{ minWidth: months.length * 26 }}>
          {[1, 0.5].map((part) => (
            <span key={part} aria-hidden className="absolute inset-x-0 border-t" style={{ bottom: `${part * 100}%` }}>
              <span className="absolute -top-2.5 right-full pr-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">{format.number((top * part) / 100, { notation: "compact", style: "currency", currency: "USD" })}</span>
            </span>
          ))}
          <ul className="flex h-full">
            {months.map((m, i) => (
              <li key={m.month} tabIndex={0} aria-label={`${name(m.month, { month: "long", year: "numeric" })}: ${t("billed")} ${formatCents(m.billed)}, ${t("received")} ${formatCents(m.received)}`} className="group relative flex h-full flex-1 items-end justify-center gap-0.5 rounded-sm outline-none hover:bg-accent/70 focus-visible:ring-3 focus-visible:ring-ring/50">
                {(["billed", "received"] as const).map((key) => (
                  <span key={key} className="relative w-2/5 max-w-5 rounded-t" style={{ height: height(m[key]), background: COLORS[key] }} aria-hidden />
                ))}
                <span aria-hidden className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-lg border bg-popover px-3 py-2 text-sm whitespace-nowrap shadow-md group-hover:block group-focus:block ${i < months.length / 2 ? "left-0" : "right-0"}`}>
                  <span className="block font-semibold">{name(m.month, { month: "long", year: "numeric" })}</span>
                  <span className="block tabular-nums">{t("billed")}: {formatCents(m.billed)}</span>
                  <span className="block tabular-nums">{t("received")}: {formatCents(m.received)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div aria-hidden className="ml-14 flex pt-1 text-center text-xs text-muted-foreground" style={{ minWidth: months.length * 26 }}>
          {months.map((m) => <span key={m.month} className="flex-1">{name(m.month, { month: "narrow" })}</span>)}
        </div>
      </div>
    </figure>
  );
}
