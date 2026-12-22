import { expect, test } from "@playwright/test";
import { addCustomer, registerWithCompany } from "./helpers";

test("owner registers, creates a company and a customer on a phone", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Тестовый сервис");
  await page.getByRole("link", { name: "Новый клиент" }).first().click();

  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByText("Укажите имя, компанию или телефон")).toBeVisible();

  await page.getByLabel("Имя", { exact: true }).fill("Анна");
  await page.getByLabel("Фамилия").fill("Примерова");
  await page.getByLabel("Телефон", { exact: true }).fill("3235550100");
  await page.getByLabel("Улица и дом").fill("100 Test Ave");
  await page.getByLabel("Город").fill("Glendale");
  await page.getByLabel("Заметка").fill("код 1234");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Анна Примерова" })).toBeVisible();
  await expect(page.getByText("(323) 555-0100")).toBeVisible();
  await expect(page.getByRole("link", { name: /Позвонить/ })).toHaveAttribute("href", "tel:3235550100");
  await expect(page.getByText("код 1234").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // the bottom menu is pinned to the screen, so the styles are really there
  const menu = await page.getByRole("navigation", { name: "Основное меню" }).boundingBox();
  expect(Math.round(menu!.y + menu!.height)).toBe(await page.evaluate(() => window.innerHeight));
});

test("edit shows what changed, delete can be undone, search finds by phone", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Правки");
  await addCustomer(page, { name: "Борис", phone: "818 555 0142" });
  await page.getByRole("link", { name: "Изменить" }).click();
  await page.getByLabel("Имя", { exact: true }).fill("Борислав");
  await page.getByLabel("Как показывать в списке").fill("Борислав Т.");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Борислав Т." })).toBeVisible();
  await expect(page.getByText("Имя: Борис → Борислав", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Удалить" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await expect(page.getByText("Клиент удалён").first()).toBeVisible();
  await page.getByRole("button", { name: "Восстановить" }).click();
  await expect(page.getByRole("link", { name: "Изменить" })).toBeVisible();

  await page.getByRole("searchbox", { name: "Имя, телефон или адрес" }).fill("(818) 555-01");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: /Борислав Т\./ })).toBeVisible();
  await expect(page.getByText("1 клиент", { exact: true })).toBeVisible();
});

test("a duplicate is shown before saving, and can be saved on purpose", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Дубли");
  await addCustomer(page, { name: "Первый", phone: "(626) 555-0101" });
  await expect(page.getByRole("heading", { name: "Первый" })).toBeVisible();
  await addCustomer(page, { name: "Второй", phone: "6265550101" });
  await expect(page.getByText("Похожий клиент уже есть")).toBeVisible();
  await expect(page.getByRole("link", { name: "Первый" })).toBeVisible();
  await page.getByRole("button", { name: "Всё равно сохранить" }).click();
  await expect(page.getByRole("heading", { name: "Второй" })).toBeVisible();
});

test("the customer with only a phone is marked as incomplete", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Неполные");
  await addCustomer(page, { phone: "2135550177" });
  await expect(page.getByRole("heading", { name: "Customer" })).toBeVisible();
  await page.goto("/customers?filter=needs_details");
  await expect(page.getByRole("link", { name: /Customer.*Нужно дополнить/ })).toBeVisible();
});

test("interface switches to English and back", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Языки");
  await page.goto("/settings");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.goto("/customers");
  await expect(page.getByRole("heading", { name: "Customers", exact: true })).toBeVisible();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Русский" }).click();
  await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();
});
