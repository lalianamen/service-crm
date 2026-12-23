"use server";

import { z } from "zod";
import { readAddresses, type FoundAddress } from "@/lib/address";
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
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    return response.ok ? readAddresses(await response.json(), typed) : null;
  } catch {
    // Not logged: the request holds the key and a customer's address.
    return null;
  }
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
