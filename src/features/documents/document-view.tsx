import type { ReactNode } from "react";
import { formatCents } from "@/domain/money";
import { cn } from "@/lib/utils";
import type { Snapshot } from "@/schemas/document";
import { itemKinds } from "@/schemas/job";
import { amountOf, day, detailOf, dueOf, factsOf, issuerLines, kindNames, PARTIAL, paymentAmount, paymentName, titleOf } from "./words";

/** The document on a screen and on paper from the browser. The PDF is drawn from the same data in document-pdf. */
export function DocumentView({ snapshot: s, logo, footer }: { snapshot: Snapshot; logo: string | null; footer?: (option: Snapshot["options"][number]) => ReactNode }) {
  const many = s.options.length > 1;
  const { paid, balance } = dueOf(s);
  return (
    <article lang="en" className="rounded-xl border bg-white p-5 text-[#16232b] md:p-10 print:border-0 print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- the picture is inside the page already */}
          {logo && <img src={`data:image/png;base64,${logo}`} alt="" className="mb-3 max-h-28 max-w-56 object-contain" />}
          <p className="text-lg font-semibold break-words">{s.issuer.name}</p>
          {issuerLines(s).map((line) => <p key={line} className="text-sm break-words text-[#51646f]">{line}</p>)}
        </div>
        <div>
          <h2 className="text-2xl font-semibold">{titleOf(s)}</h2>
          <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-4 text-sm">
            {factsOf(s).map(([name, value]) => (
              <div key={name} className="contents"><dt className="text-[#51646f]">{name}</dt><dd className="text-right">{value}</dd></div>
            ))}
          </dl>
        </div>
      </header>
      <div className="mt-6 grid gap-4 border-y py-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-[#51646f]">{s.kind === "invoice" ? "Bill to" : "Prepared for"}</p>
          <p className="text-base font-semibold break-words">{s.customer.name}</p>
          {[s.customer.address, s.customer.phone, s.customer.email].filter(Boolean).map((x) => <p key={x} className="break-words">{x}</p>)}
        </div>
        {s.place && (
          <div>
            <p className="text-[#51646f]">Service address</p>
            <p className="text-base break-words">{s.place}</p>
          </div>
        )}
      </div>
      {s.title && <p className="mt-5 text-lg font-semibold break-words">{s.title}</p>}
      {s.message && <p className="mt-2 break-words whitespace-pre-line">{s.message}</p>}
      {many && (
        <ul className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3" aria-label="Options">
          {s.options.map((option, n) => (
            <li key={option.id}>
              <a href={`#option-${n + 1}`} className="block h-full rounded-xl border p-3 outline-none hover:bg-[#f1f5f6] focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="block break-words">{option.name || `Option ${n + 1}`}</span>
                <span className="block text-lg font-semibold tabular-nums">{formatCents(option.total)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {s.options.map((option, n) => (
        <section key={option.id} id={many ? `option-${n + 1}` : undefined} className={cn("mt-6", many && "rounded-xl border p-4 print:break-inside-avoid")} aria-label={option.name || `Option ${n + 1}`}>
          {many && <h3 className="mb-3 text-xl font-semibold break-words">{option.name || `Option ${n + 1}`}</h3>}
          {itemKinds.map((kind) => {
            const items = option.items.filter((i) => i.kind === kind);
            return items.length > 0 && (
              <section key={kind} className="mb-5" aria-label={kindNames[kind]}>
                <h4 className="border-b pb-1 text-sm font-semibold text-[#51646f]">{kindNames[kind]}</h4>
                <ul className="divide-y">
                  {items.map((item, i) => (
                    <li key={i} className="grid grid-cols-[1fr_auto] gap-x-4 py-2 print:break-inside-avoid">
                      <span className="min-w-0 font-medium break-words">{item.name}</span>
                      <span className="text-right tabular-nums">{amountOf(item)}</span>
                      {detailOf(item) && <span className="col-span-2 text-sm text-[#51646f]">{detailOf(item)}</span>}
                      {item.description && <span className="col-span-2 text-sm break-words whitespace-pre-line text-[#51646f]">{item.description}</span>}
                      {item.children.map((c, k) => (
                        <span key={k} className="col-span-2 grid grid-cols-[1fr_auto] gap-4 pl-4 text-sm text-[#51646f]">
                          <span className="min-w-0 break-words">{c.name}{c.quantity !== 1 && ` × ${c.quantity}`}</span>
                          <span className="tabular-nums">{Boolean(c.total_cents) && formatCents(c.total_cents!)}</span>
                        </span>
                      ))}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {option.partial && <p className="mb-3 text-sm text-[#51646f]">{PARTIAL}</p>}
          <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-y-1 tabular-nums print:break-inside-avoid">
            {(option.discount > 0 || option.tax > 0) && <><dt>Subtotal</dt><dd className="text-right">{formatCents(option.subtotal)}</dd></>}
            {option.discount > 0 && <><dt>Discount</dt><dd className="text-right">-{formatCents(option.discount)}</dd></>}
            {option.tax > 0 && <><dt>Tax ({option.tax_rate}%)</dt><dd className="text-right">{formatCents(option.tax)}</dd></>}
            <dt className="border-t pt-1 text-lg font-semibold">Total</dt>
            <dd className="border-t pt-1 text-right text-lg font-semibold">{formatCents(option.total)}</dd>
            {s.payments.map((p, i) => (
              <div key={i} className="contents text-sm text-[#51646f]"><dt>{paymentName(p)}</dt><dd className="text-right">{paymentAmount(p)}</dd></div>
            ))}
            {s.kind === "invoice" && (
              <>
                {paid !== 0 && <><dt>Paid</dt><dd className="text-right">{formatCents(paid)}</dd></>}
                <dt className="border-t pt-1 text-lg font-semibold">Balance due</dt>
                <dd className="border-t pt-1 text-right text-lg font-semibold">{formatCents(balance)}</dd>
              </>
            )}
          </dl>
          {footer?.(option)}
        </section>
      ))}
      {s.kind === "estimate" && s.valid_until && <p className="mt-6 text-sm text-[#51646f]">Prices are valid until {day(s.valid_until)}.</p>}
      {s.terms && <div className="mt-6 text-sm"><p className="font-semibold">Terms</p><p className="break-words whitespace-pre-line text-[#51646f]">{s.terms}</p></div>}
      {s.thanks && <p className="mt-6 break-words whitespace-pre-line">{s.thanks}</p>}
      {s.issuer.papers && (
        <div className="mt-6 border-t pt-3 text-xs text-[#51646f] print:break-inside-avoid">
          <p className="font-semibold">License and insurance</p>
          {s.issuer.papers.map((line, i) => <p key={i} className="break-words">{line}</p>)}
        </div>
      )}
    </article>
  );
}
