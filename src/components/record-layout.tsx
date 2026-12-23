import type { ReactNode } from "react";

/**
 * The page of an estimate, a job or an invoice. On a computer the customer stands on the left with everything of
 * second order below; on a phone it goes: steps, customer, the document, the rest.
 */
export function RecordLayout({ steps, side, main, more }: { steps: ReactNode; side: ReactNode; main: ReactNode; more: ReactNode }) {
  return (
    <div data-wide className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] print:block">
      <div className="min-w-0 lg:col-start-2 print:hidden">{steps}</div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 lg:col-start-1 lg:row-span-2 lg:row-start-1 print:hidden">{side}</div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-2 print:block">{main}</div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 lg:col-start-1 lg:row-start-3 print:hidden">{more}</div>
    </div>
  );
}
