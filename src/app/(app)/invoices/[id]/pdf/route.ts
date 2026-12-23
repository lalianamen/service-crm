import { pdfResponse } from "@/features/documents/document-pdf";
import { getRevision } from "@/server/documents";
import { getInvoice } from "@/server/invoices";

/** ?version= a copy that was sent; without it the invoice the way it is now. */
export async function GET(request: Request, { params }: RouteContext<"/invoices/[id]/pdf">) {
  const { id } = await params;
  const version = Number(new URL(request.url).searchParams.get("version"));
  const invoice = await getInvoice(id);
  const found = Number.isInteger(version) && version > 0 ? await getRevision("invoice", id, version) : invoice;
  return found ? pdfResponse(found.snapshot, found.logo) : new Response(null, { status: 404 });
}
