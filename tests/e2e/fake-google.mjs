// Loaded into the test server: answers in place of Google, so tests need neither the internet nor real accounts.
// The other half, Google's page itself, is in google.ts.
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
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
