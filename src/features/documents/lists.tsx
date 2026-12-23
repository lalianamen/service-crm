import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/domain/money";
import type { EstimateRow } from "@/server/estimates";
import type { InvoiceRow } from "@/server/invoices";
import { EstimateBadge, stateOf } from "./estimate-badge";
import { PayBadge } from "./pay-badge";

const row =
  "grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 md:grid-cols-[2fr_2fr_11rem_8rem] md:items-center";
const second = "col-span-2 row-start-2 min-w-0 text-sm text-muted-foreground md:col-span-1 md:row-start-auto";
const sum = "col-start-2 row-start-3 text-right font-semibold tabular-nums md:col-start-auto md:row-start-auto";

/** A date without time, the same in every time zone. */
const dayFormat = async () => {
  const format = await getFormatter();
  return (day: string) => format.dateTime(new Date(`${day}T00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
};

export async function InvoiceList({ invoices, company }: { invoices: InvoiceRow[]; company: string }) {
  const t = await getTranslations();
  const day = await dayFormat();
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {invoices.map((i) => (
        <li key={i.id}>
          <Link href={`/invoices/${i.id}`} className={row}>
            <span className="min-w-0">
              <span className="block font-semibold break-words">{i.customer}</span>
              <span className="block text-sm break-words text-muted-foreground">{[`№${i.number}`, i.title, i.issuer !== company && i.issuer].filter(Boolean).join(", ")}</span>
            </span>
            <span className={second}>{t("invoices.dates", { date: day(i.invoice_date), due: day(i.due_date) })}</span>
            <span className="flex flex-wrap justify-end gap-1 md:justify-start">
              <PayBadge status={i.pay_status} balance={i.balance_cents} />
              {i.status === "draft" && <Badge variant="outline">{t("invoices.notSent")}</Badge>}
            </span>
            <span className={sum}>{formatCents(i.total_cents)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export async function EstimateList({ estimates, timezone }: { estimates: EstimateRow[]; timezone: string }) {
  const t = await getTranslations("estimates");
  const format = await getFormatter();
  const day = await dayFormat();
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {estimates.map((e) => (
        <li key={e.id}>
          <Link href={`/estimates/${e.id}`} className={row}>
            <span className="min-w-0">
              <span className="block font-semibold break-words">{e.customer}</span>
              <span className="block text-sm break-words text-muted-foreground">{[`№${e.number}`, e.title].filter(Boolean).join(", ")}</span>
            </span>
            <span className={second}>
              {e.address && <span className="block break-words">{e.address}</span>}
              {t("dates", { date: format.dateTime(new Date(e.created_at), { dateStyle: "medium", timeZone: timezone }), until: day(e.valid_until) })}
            </span>
            <span className="flex flex-wrap justify-end gap-1 md:justify-start">
              <EstimateBadge status={stateOf(e)} />
              {e.options > 1 && <Badge variant="outline">{t("optionCount", { count: e.options })}</Badge>}
              {e.job_id && <Badge variant="outline">{t("inWork")}</Badge>}
            </span>
            <span className={sum}>{e.low_cents === e.high_cents ? formatCents(e.high_cents) : `${formatCents(e.low_cents)} – ${formatCents(e.high_cents)}`}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
