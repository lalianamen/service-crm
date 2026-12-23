import { pdfResponse } from "@/features/documents/document-pdf";
import { getRevision } from "@/server/documents";
import { getEstimate } from "@/server/estimates";

/** ?version= a copy that was sent; without it the estimate the way it is now. */
export async function GET(request: Request, { params }: RouteContext<"/estimates/[id]/pdf">) {
  const { id } = await params;
  const version = Number(new URL(request.url).searchParams.get("version"));
  const estimate = await getEstimate(id);
  const found = Number.isInteger(version) && version > 0 ? await getRevision("estimate", id, version) : estimate;
  return found ? pdfResponse(found.snapshot, found.logo) : new Response(null, { status: 404 });
}
