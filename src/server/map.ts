import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";
import { allowAttempt } from "./auth";
import { requireCompany } from "./context";

const found = z.object({ results: z.array(z.object({ lat: z.number(), lon: z.number(), street: z.string().optional() })) });

/** A picture of the streets around an address. The directory gets the address alone, not whose it is. Null: no map. */
export async function mapOf(address: string): Promise<ArrayBuffer | null> {
  const { user } = await requireCompany();
  const apiKey = env.geoapifyKey;
  const text = z.string().trim().min(5).max(500).safeParse(address);
  // the free plan is shared with the address suggestions
  if (!apiKey || !text.success || !(await allowAttempt("map", user.id, 120, 60))) return null;
  const ask = async (url: string, query: Record<string, string>) => {
    const response = await fetch(`${url}?${new URLSearchParams({ ...query, apiKey })}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!response.ok) throw new Error("no answer");
    return response;
  };
  try {
    const answer = await ask("https://api.geoapify.com/v1/geocode/search", { text: text.data, filter: "countrycode:us", format: "json", limit: "1" });
    const point = found.parse(await answer.json()).results[0];
    // only a city was recognized: a pin in the middle of it would mislead
    if (!point?.street) return null;
    const at = `lonlat:${point.lon},${point.lat}`;
    const map = await ask("https://maps.geoapify.com/v1/staticmap", {
      style: "osm-bright", width: "480", height: "300", scaleFactor: "2", format: "jpeg", center: at, zoom: "14", marker: `${at};color:#0b5a66;size:48`,
    });
    return map.headers.get("content-type")?.startsWith("image/") ? await map.arrayBuffer() : null;
  } catch {
    // Not logged: the request holds the key and a customer's address.
    return null;
  }
}
