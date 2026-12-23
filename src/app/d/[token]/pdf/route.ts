import { pdfResponse } from "@/features/documents/document-pdf";
import { openDocument } from "@/server/documents";

export async function GET(_: Request, { params }: RouteContext<"/d/[token]/pdf">) {
  const found = await openDocument((await params).token);
  return found ? pdfResponse(found.snapshot, found.logo) : new Response(null, { status: 404 });
}
