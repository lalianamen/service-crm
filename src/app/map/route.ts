import { mapOf } from "@/server/map";

/** The address comes in the body, so that it stays out of the logs of addresses. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const address = body && typeof body === "object" && "address" in body ? String(body.address) : "";
  const map = await mapOf(address);
  return map ? new Response(map, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } }) : new Response(null, { status: 404 });
}
