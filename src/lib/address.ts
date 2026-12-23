import { z } from "zod";

/** An address found by the directory. `exact` is false when it knows the street, but not this house. */
export type FoundAddress = { street: string; city: string; state: string; zip: string; exact: boolean };

// The usual US short forms, the way people type them: "1200 S Brand Blvd".
const DIRECTIONS: Record<string, string> = {
  north: "N", south: "S", east: "E", west: "W", northeast: "NE", northwest: "NW", southeast: "SE", southwest: "SW",
};
const SUFFIXES: Record<string, string> = {
  avenue: "Ave", boulevard: "Blvd", circle: "Cir", court: "Ct", drive: "Dr", freeway: "Fwy", highway: "Hwy", lane: "Ln",
  parkway: "Pkwy", place: "Pl", road: "Rd", square: "Sq", street: "St", terrace: "Ter", trail: "Trl",
};

export function shortStreet(name: string) {
  const words = name.trim().split(/\s+/);
  const last = words.length - 1;
  const suffix = SUFFIXES[words[last].toLowerCase()];
  // "Avenue of the Stars" and "West Boulevard" keep the word that is the name itself
  if (last > 0 && suffix) words[last] = suffix;
  if (last > (suffix ? 1 : 0)) words[0] = DIRECTIONS[words[0].toLowerCase()] ?? words[0];
  return words.join(" ");
}

const text = z.string().optional().catch(undefined);
const answer = z.object({
  results: z.array(z.object({ housenumber: text, street: text, city: text, state_code: text, postcode: text })),
});

/** Turns an answer of Geoapify into addresses. `typed` is what the person typed, if they searched by text. */
export function readAddresses(json: unknown, typed = ""): FoundAddress[] {
  const typedNumber = /^\s*(\d+[a-z]?)\s/i.exec(typed)?.[1];
  const found = new Map<string, FoundAddress>();
  for (const place of answer.parse(json).results) {
    if (!place.street) continue;
    // Not finding the house, the directory offers its neighbors. The number typed by the person wins.
    const exact = Boolean(place.housenumber) && (!typedNumber || parseInt(place.housenumber!) === parseInt(typedNumber));
    const address = {
      street: [exact ? place.housenumber : typedNumber, shortStreet(place.street)].filter(Boolean).join(" "),
      city: place.city ?? "",
      state: place.state_code ?? "",
      // A long street has several ZIP codes: without the house it would be a guess. Some houses come with "91204;91206".
      zip: exact && /^\d{5}$/.test(place.postcode ?? "") ? place.postcode! : "",
      exact,
    };
    // The directory often holds one house several times with different ZIP codes, see readZip.
    const key = `${address.street}|${address.city}`.toLowerCase();
    const known = found.get(key);
    if (!known) found.set(key, address);
    else if (exact && !known.exact) Object.assign(known, address);
  }
  const all = [...found.values()];
  // by location a street without a house is only noise next to real houses
  const houses = typed ? [] : all.filter((a) => a.exact);
  return houses.length ? houses : all;
}

const matches = z.object({
  result: z.object({ addressMatches: z.array(z.object({ matchedAddress: z.string() })) }),
});

/** The ZIP code in an answer of the US Census, if it found this very street and house and is sure. */
export function readZip(json: unknown, street: string): string | null {
  const zips = matches
    .parse(json)
    .result.addressMatches.map((m) => m.matchedAddress.split(",").map((part) => part.trim()))
    .filter((parts) => parts[0].toLowerCase() === street.toLowerCase())
    .map((parts) => parts[parts.length - 1]);
  return new Set(zips).size === 1 ? zips[0] : null;
}

/** The way to an address in the maps of the phone. */
export const routeTo = (address: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
