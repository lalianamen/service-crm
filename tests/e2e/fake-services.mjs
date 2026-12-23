// Loaded into the test server: answers in place of Google and of the address directory, so tests need neither
// the internet nor real accounts. The other half, Google's page itself, is in google.ts.
const place = (housenumber, postcode) => ({ housenumber, street: "South Test Boulevard", city: "Glendale", state_code: "CA", postcode });
function addresses(url) {
  const { pathname, searchParams } = new URL(url);
  if (pathname.endsWith("/reverse")) return Response.json({ results: [place("700", "91205"), place("702", "91205")] });
  const text = searchParams.get("text");
  if (text.includes("Broken")) return new Response("", { status: 503 });
  if (text.startsWith("999 ")) return Response.json({ results: [place(undefined, "91203")] });
  return Response.json({ results: text.includes("S Test") ? [place("1200", "91204"), place("1200", "91204")] : [] });
}

// The official ZIP of 702 differs from the one in the directory, and 999 is not known at all.
function census(url) {
  const { searchParams } = new URL(url);
  const zip = { 1200: "91204", 702: "91206" }[parseInt(searchParams.get("street"))];
  const found = zip && searchParams.has("city") ? [{ matchedAddress: `${searchParams.get("street").toUpperCase()}, GLENDALE, CA, ${zip}` }] : [];
  return Response.json({ result: { addressMatches: found } });
}

const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://api.geoapify.com/")) return addresses(url);
  if (url.startsWith("https://geocoding.geo.census.gov/")) return census(url);
  if (url !== "https://oauth2.googleapis.com/token") return real(input, init);
  const body = new URLSearchParams(String(init?.body ?? (input instanceof Request ? await input.text() : "")));
  // the test code is the profile itself; the token is read without checking its signature, as it comes from Google directly
  return Response.json({
    access_token: "secret-access-token",
    token_type: "Bearer",
    expires_in: 3600,
    id_token: `e30.${body.get("code")}.x`,
  });
};
