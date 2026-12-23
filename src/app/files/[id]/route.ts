import { fileLink } from "@/server/files";

/** Every view asks the database first; the storage itself is closed. */
export async function GET(request: Request, { params }: RouteContext<"/files/[id]">) {
  const preview = new URL(request.url).searchParams.has("preview");
  const link = await fileLink((await params).id, preview);
  if (!link) return new Response(null, { status: 404 });
  return new Response(null, { status: 302, headers: { Location: link, "Cache-Control": preview ? "private, max-age=240" : "no-store" } });
}
