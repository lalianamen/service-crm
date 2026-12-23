"use server";

import { z } from "zod";
import { readAddresses, readZip, type FoundAddress } from "@/lib/address";
import { env } from "@/lib/env";
import { MANAGERS, requireCompany } from "./context";

/** `null` means that the directory did not answer. The address can always be typed by hand. */
export type AddressAnswer = FoundAddress[] | null;

// Every company works in the Los Angeles time zone for now, so nearby streets come first.
const NEAR = "proximity:-118.2437,34.0522";

/** The directory gets only the text or the point: not who the customer is, nor who asks. */
async function ask(method: "autocomplete" | "reverse", params: Record<string, string>, typed?: string): Promise<AddressAnswer> {
  const apiKey = env.geoapifyKey;
  if (!apiKey) return null;
  const query = new URLSearchParams({ ...params, format: "json", lang: "en", limit: "5", apiKey });
  try {
    const response = await fetch(`https://api.geoapify.com/v1/geocode/${method}?${query}`, {
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    return response.ok ? readAddresses(await response.json(), typed) : null;
  } catch {
    // Not logged: the request holds the key and a customer's address.
    return null;
  }
}

/**
 * The ZIP codes of the directory are often wrong, and the ZIP goes on invoices. The US Census has the official
 * street ranges: free, without a key. `null` means that it could not confirm any.
 */
export async function confirmZip(input: { street: string; city: string; state: string; zip: string }): Promise<string | null> {
  await requireCompany(MANAGERS);
  const part = z.string().max(300);
  const { street, city, state, zip } = z.object({ street: part, city: part, state: part, zip: part }).parse(input);
  const find = async (place: Record<string, string>) => {
    const query = new URLSearchParams({ street, state, ...place, benchmark: "Public_AR_Current", format: "json" });
    try {
      const response = await fetch(`https://geocoding.geo.census.gov/geocoder/locations/address?${query}`, {
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
      });
      return response.ok ? readZip(await response.json(), street) : null;
    } catch {
      return null;
    }
  };
  // "Los Angeles" is called Van Nuys or Studio City there, so the ZIP itself is tried too
  const [byCity, byZip] = await Promise.all([city ? find({ city }) : null, zip ? find({ zip }) : null]);
  return byCity ?? byZip;
}

export async function suggestAddresses(input: string): Promise<AddressAnswer> {
  await requireCompany(MANAGERS);
  const text = z.string().trim().min(3).max(300).safeParse(input);
  if (!text.success) return [];
  return ask("autocomplete", { text: text.data, filter: "countrycode:us", bias: NEAR }, text.data);
}

export async function addressesAt(input: { lat: number; lon: number }): Promise<AddressAnswer> {
  await requireCompany(MANAGERS);
  const point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).parse(input);
  return ask("reverse", { lat: point.lat.toFixed(5), lon: point.lon.toFixed(5) });
}
