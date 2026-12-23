import { expect, test } from "@playwright/test";
import { registerWithCompany } from "./helpers";

test("company details are saved, a wrong tax rate keeps what was typed", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Реквизиты");
  await page.goto("/settings/company");
  await page.getByLabel("Город").fill("Los Angeles");
  await page.getByLabel("Налог по умолчанию, %").fill("120");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Проверьте заполненные поля")).toBeVisible();
  await expect(page.getByLabel("Город")).toHaveValue("Los Angeles");
  await page.getByLabel("Налог по умолчанию, %").fill("9,75");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Сохранено")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Налог по умолчанию, %")).toHaveValue("9.75");
});

test("later sections say when they arrive", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Разделы");
  await page.getByRole("link", { name: "Счета" }).click();
  await expect(page.getByText("Он появится на этапе 3.")).toBeVisible();
});

test("a section that is not ready offers no other action and does not scroll", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Неготовое");
  // the strip for the badge of the hosting, as on the real site
  await page.evaluate(() => document.documentElement.setAttribute("data-host-badge", "1"));
  await expect(page.getByRole("link", { name: "Новый клиент" })).not.toHaveCount(0);
  await page.getByRole("link", { name: "Сметы" }).click();
  await expect(page.getByText("Он появится на этапе 4.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Новый клиент" })).toHaveCount(0);
  const extra = () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(await extra()).toBe(0);

  // from the bottom of a long page the next one opens at its top, with the title below the header
  await page.goto("/settings/company");
  await page.evaluate(() => document.documentElement.setAttribute("data-host-badge", "1"));
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.getByRole("navigation").getByRole("link", { name: "Клиенты" }).click();
  const title = page.getByRole("heading", { level: 1, name: "Клиенты" });
  await expect(title).toBeVisible();
  const header = await page.getByRole("banner").boundingBox();
  await expect.poll(async () => (await title.boundingBox())!.y).toBeGreaterThanOrEqual(header!.height);
  const side = await page.getByRole("complementary").boundingBox();
  expect(Math.round(side!.y + side!.height)).toBeGreaterThanOrEqual(420);
});
