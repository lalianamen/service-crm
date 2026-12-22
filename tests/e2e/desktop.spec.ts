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
