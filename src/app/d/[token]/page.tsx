import type { Metadata } from "next";
import { Download } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { buttonClass } from "@/components/ui/button";
import { AnswerForm } from "@/features/documents/answer-form";
import { DocumentView } from "@/features/documents/document-view";
import { openDocument } from "@/server/documents";

// The page of a customer: in English, like the documents, and out of search engines.
export const metadata: Metadata = { title: "Document", robots: { index: false, follow: false } };

export default async function PublicDocument({ params }: PageProps<"/d/[token]">) {
  const { token } = await params;
  const found = await openDocument(token);
  if (!found)
    return (
      <main lang="en" className="mx-auto grid min-h-dvh max-w-md place-content-center gap-2 p-6 text-center">
        <h1 className="text-2xl font-semibold">This link no longer works</h1>
        <p className="text-muted-foreground">Please ask the company that sent it for a new one.</p>
      </main>
    );
  const { snapshot, options, version, today } = found;
  const answered = options?.find((o) => o.status === "approved");
  const declined = !answered && options?.some((o) => o.status === "declined");
  const expired = Boolean(snapshot.valid_until && snapshot.valid_until < today);
  const open = snapshot.kind === "estimate" && !answered && !declined && !expired;
  return (
    <main lang="en" className="mx-auto max-w-3xl p-3 pb-24 md:p-8 print:p-0">
      <h1 className="sr-only">{snapshot.kind === "invoice" ? "Invoice" : "Estimate"} from {snapshot.issuer.name}</h1>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <a href={`/d/${token}/pdf`} className={buttonClass({ variant: "outline" })}><Download aria-hidden />Download PDF</a>
        <PrintButton label="Print" />
      </div>
      {answered && (
        <p role="status" className="mb-4 rounded-xl bg-success p-4 text-success-foreground print:hidden">
          <span className="font-semibold">Approved{snapshot.options.length > 1 && `: ${snapshot.options.find((o) => o.id === answered.id)?.name || "option"}`}.</span> Thank you{answered.answered_name && `, ${answered.answered_name}`}.
        </p>
      )}
      {declined && <p role="status" className="mb-4 rounded-xl bg-muted p-4 print:hidden">This estimate was declined. If you changed your mind, please contact {snapshot.issuer.name}.</p>}
      {open === false && expired && !answered && !declined && (
        <p className="mb-4 rounded-xl bg-warning p-4 text-warning-foreground print:hidden">This estimate has expired. Please contact {snapshot.issuer.name} for current prices.</p>
      )}
      <DocumentView
        snapshot={snapshot}
        logo={found.logo}
        footer={open ? (option) => <AnswerForm token={token} version={version} option={option.id} label={snapshot.options.length > 1 ? "Approve this option" : "Approve"} /> : undefined}
      />
      {open && <div className="mt-4 print:hidden"><AnswerForm token={token} version={version} option="" label="Decline" /></div>}
    </main>
  );
}
