import { expect, test } from "@playwright/test";
import { addCustomer, addTyped, block, registerWithCompany } from "./helpers";

test("on a computer the customer stands on the left, and lines open with their descriptions", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Раскладка");
  await addCustomer(page, { name: "Анна Примерова", phone: "3235550100", street: "100 Test Ave" });
  await expect(page.getByRole("heading", { level: 1, name: "Анна Примерова" })).toBeVisible();
  await page.getByRole("link", { name: "Новая смета" }).click();
  await expect(page.getByLabel("Улица и дом")).toHaveValue("100 Test Ave");
  await page.getByLabel("Город").fill("Glendale");
  await expect(page.getByRole("link", { name: /^Карта: 100 Test Ave, Glendale/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Позвонить/ })).toBeVisible();

  const row = await addTyped(page, "Работы", "Mini-split installation", "10000");
  await row.getByLabel("Описание").fill("Installation of two condensers.\nPressure test.");
  await row.getByRole("button", { name: /^Скопировать/ }).click();
  const lines = block(page, "Работы").getByRole("listitem");
  await expect(lines).toHaveCount(2);
  await expect(lines.last().getByLabel("Описание")).toHaveValue("Installation of two condensers.\nPressure test.");
  await expect(page.getByText("$20,000.00").first()).toBeVisible();
  await page.getByRole("button", { name: "Кратко" }).click();
  await expect(page.getByRole("textbox", { name: "Описание" })).toHaveCount(0);
  await page.getByRole("button", { name: "С описанием" }).click();
  await lines.last().getByRole("button", { name: /^Убрать/ }).click();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Смета №1" })).toBeVisible();
  await expect(page.getByRole("article")).toContainText("Pressure test.");

  const place = page.getByRole("link", { name: /^Карта:/ });
  const customer = (await place.boundingBox())!;
  const steps = (await page.getByRole("navigation", { name: "Этапы документа" }).boundingBox())!;
  expect(customer.x + customer.width).toBeLessThan(steps.x);
  // the address reads as a line until it has to be changed
  await page.getByRole("link", { name: "Изменить", exact: true }).click();
  await expect(page.getByLabel("Улица и дом")).toHaveCount(0);
  await page.getByRole("button", { name: "Изменить адрес" }).click();
  await page.getByLabel("Улица и дом").fill("5 Nowhere St");
  await expect(place).toHaveCount(0);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("article")).toContainText("5 Nowhere St");
});
