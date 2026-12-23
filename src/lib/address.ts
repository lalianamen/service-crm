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
  // "Avenue Of The Stars" and "West Boulevard" keep the word that is the name itself
  if (last > 0) words[last] = SUFFIXES[words[last].toLowerCase()] ?? words[last];
  if (last > 1) words[0] = DIRECTIONS[words[0].toLowerCase()] ?? words[0];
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
    const exact = Boolean(place.housenumber);
    const address = {
      street: [place.housenumber ?? typedNumber, shortStreet(place.street)].filter(Boolean).join(" "),
      city: place.city ?? "",
      state: place.state_code ?? "",
      // A long street has several ZIP codes. Without the house it would be a guess.
      zip: exact ? (place.postcode ?? "") : "",
      exact,
    };
    const key = `${address.street}|${address.city}|${address.zip}`.toLowerCase();
    if (!found.has(key)) found.set(key, address);
  }
  return [...found.values()];
}
