import { test } from "@playwright/test";
import { walkBack } from "./back-pages";

test("every inner page has the way back in one place", async ({ page }) => {
  await walkBack(page);
});
