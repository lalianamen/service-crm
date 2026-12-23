import { expect, test } from "@playwright/test";
import { fillSignup, newEmail, registerWithCompany } from "./helpers";

const closed = "http://127.0.0.1:3101";

test("with registration closed only an invitation opens it", async ({ page, browser }) => {
  // there are accounts already, so even the right setup link is dead
  await registerWithCompany(page, "Первый", "Закрытая");
  const stranger = await (await browser.newContext({ locale: "ru-RU" })).newPage();
  await stranger.goto(`${closed}/login`);
  await expect(stranger.getByRole("link", { name: "Создать аккаунт" })).toHaveCount(0);
  for (const path of ["/signup", "/signup?setup=test-setup-token", "/signup?setup=wrong", "/signup?next=/invite/made-up"]) {
    await stranger.goto(closed + path);
    await expect(stranger.getByText("Регистрация закрыта"), path).toBeVisible();
    await expect(stranger.getByRole("button", { name: "Создать аккаунт" })).toHaveCount(0);
  }

  await page.goto("/settings/team");
  await page.getByRole("button", { name: "Создать ссылку" }).click();
  const link = await page.getByRole("textbox", { name: /Ссылка готова/ }).inputValue();
  await stranger.goto(closed + new URL(link).pathname);
  await stranger.getByRole("link", { name: "Создать аккаунт" }).click();
  await fillSignup(stranger, "По приглашению", newEmail());
  await stranger.getByRole("button", { name: "Присоединиться" }).click();
  await expect(stranger.getByRole("heading", { name: "Здравствуйте, По приглашению" })).toBeVisible();
});
