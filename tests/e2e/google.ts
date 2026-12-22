import type { Page } from "@playwright/test";

export type GoogleAccount = { sub: string; email: string; name: string };

/** From now on Google's page in this browser answers at once: this person agreed, or pressed "Cancel". */
export async function useGoogle(page: Page, account: GoogleAccount | "cancel") {
  await page.unroute("https://accounts.google.com/**");
  await page.route("https://accounts.google.com/**", (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const back = new URL(asked.get("redirect_uri")!);
    back.searchParams.set("state", asked.get("state")!);
    if (account === "cancel") back.searchParams.set("error", "access_denied");
    else back.searchParams.set("code", Buffer.from(JSON.stringify({ ...account, email_verified: true })).toString("base64url"));
    return route.fulfill({ status: 302, headers: { location: back.href } });
  });
}
