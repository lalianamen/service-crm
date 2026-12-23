import { expect, test } from "@playwright/test";
import { addCustomer, registerWithCompany } from "./helpers";

test("owner registers, creates a company and a customer on a phone", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Тестовый сервис");
  await page.getByRole("button", { name: "Создать" }).click();
  await page.getByRole("menuitem", { name: "Новый клиент" }).click();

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

test("a business keeps its office address, a homeowner's address is not an office", async ({ page }) => {
  await registerWithCompany(page, "Офис", "Для компаний");
  await page.goto("/customers/new");
  const office = page.getByRole("checkbox", { name: "Это офис, для счетов" });
  await expect(office).not.toBeChecked();
  await page.getByText("Компания", { exact: true }).first().click();
  await expect(office).toBeChecked();
  await expect(page.getByText("Впишите только адрес офиса")).toBeVisible();
  await page.getByRole("textbox", { name: "Компания" }).fill("Управдом LLC");
  await page.getByLabel("Улица и дом").fill("500 Office Blvd");

  await page.getByRole("button", { name: "Добавить адрес" }).click();
  await page.getByLabel("Улица и дом").nth(1).fill("7 Second St");
  await expect(office.nth(1)).not.toBeChecked();
  await office.nth(1).check();
  await expect(office.nth(0)).not.toBeChecked();
  await office.nth(0).check();
  await expect(office.nth(1)).not.toBeChecked();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();

  const card = page.getByRole("listitem").filter({ hasText: "500 Office Blvd" }).first();
  await expect(card).toContainText("Офис, для счетов");
  await expect(page.getByRole("listitem").filter({ hasText: "7 Second St" }).first()).not.toContainText("Офис, для счетов");
  await page.getByRole("link", { name: "Изменить" }).first().click();
  await expect(page.getByRole("radio", { name: "Компания" })).toBeChecked();
  await expect(office.nth(0)).toBeChecked();
});

test("an address is suggested while typing and by location, and can always be typed by hand", async ({ page, context }) => {
  await registerWithCompany(page, "Адрес", "Подсказки");
  await page.goto("/customers/new");
  const street = page.getByLabel("Улица и дом");
  const zip = page.getByLabel("ZIP");
  await page.getByLabel("Имя", { exact: true }).fill("Анна");

  await street.pressSequentially("1200 S Test");
  await expect(page.getByRole("option")).toHaveCount(1);
  await street.press("ArrowDown");
  await street.press("Enter");
  await expect(street).toHaveValue("1200 S Test Blvd");
  await expect(page.getByLabel("Город")).toHaveValue("Glendale");
  await expect(page.getByLabel("Штат")).toHaveValue("CA");
  await expect(zip).toHaveValue("91204");
  await expect(page.getByRole("option")).toHaveCount(0);

  // the street is known, the house is not: the number stays, the ZIP is not guessed
  await street.fill("999 S Test");
  await page.getByRole("option", { name: /999 S Test Blvd/ }).click();
  await expect(zip).toHaveValue("");
  await expect(page.getByText("впишите ZIP")).toBeVisible();

  await context.clearPermissions();
  await page.getByRole("button", { name: "Я на месте" }).click();
  await expect(page.getByText("Нет доступа к местоположению")).toBeVisible();
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 34.1, longitude: -118.2 });
  await page.getByRole("button", { name: "Я на месте" }).click();
  await page.getByRole("option", { name: /702 S Test Blvd/ }).click();
  await expect(street).toHaveValue("702 S Test Blvd");
  await expect(zip).toHaveValue("91206");

  await street.fill("5 Broken Way");
  await expect(page.getByText("Подсказки сейчас недоступны")).toBeVisible();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Анна" })).toBeVisible();
  await expect(page.getByText("5 Broken Way").first()).toBeVisible();
});
