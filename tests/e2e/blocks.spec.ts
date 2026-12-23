import { expect, test } from "@playwright/test";
import { addCustomer, addTyped, block, openLine, plusIn, registerWithCompany } from "./helpers";

test("one document: four multi-zone systems, a second option, blocks shown and hidden, only the chosen one is invoiced", async ({ page, browser }) => {
  test.slow();
  await registerWithCompany(page, "Тест", "Мультизоны");
  await addCustomer(page, { name: "Test Builder", street: "10 Test St" });
  await page.getByRole("link", { name: "Новая смета" }).click();
  await page.getByLabel("Название документа").fill("Mini-Split Installation – New Construction");

  const add = async (kind: Parameters<typeof addTyped>[1], name: string, quantity: string, price: string) => {
    const row = await addTyped(page, kind, name, price);
    await row.getByLabel("Кол-во").fill(quantity);
    await row.getByRole("button", { name: "Свернуть" }).click();
  };
  await add("Работы", "Install 18,000 BTU multi-zone, 3 indoor units", "2", "1000");
  await add("Работы", "Install 18,000 BTU multi-zone, 2 indoor units", "2", "800");
  await add("Оборудование", "Outdoor condenser 18,000 BTU", "4", "2000");
  await add("Оборудование", "Indoor unit 6,000 BTU", "8", "300");
  await add("Оборудование", "Indoor unit 9,000 BTU", "2", "400");
  await add("Материалы", "Line set", "10", "50");
  await expect(block(page, "Оборудование").getByRole("listitem").first()).toContainText("4 × $2,000.00");
  await expect(page.getByText("$15,300.00")).toBeVisible();
  // nothing is wider than the phone, also with a long sum next to the buttons of a block
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);

  // the warranty waits switched off, and its text can be kept for the next time
  await expect(block(page, "Гарантия")).toHaveCount(0);
  await page.getByRole("switch", { name: "Блок включён: Гарантия" }).click();
  const warranty = await addTyped(page, "Гарантия", "Test labor warranty");
  await expect(warranty.getByLabel("Срок")).toBeFocused();
  await warranty.getByLabel("Срок").fill("1 year");
  await warranty.getByLabel("Текст гарантии").fill("Test text of the warranty.");
  await warranty.getByRole("button", { name: "Сохранить в прайс" }).click();

  // a block that is off keeps its lines and leaves the total
  await page.getByRole("switch", { name: "Блок включён: Материалы" }).click();
  await expect(page.getByText("Внутри сохранена 1 позиция.")).toBeVisible();
  await expect(page.getByText("$14,800.00")).toBeVisible();
  await page.getByRole("switch", { name: "Блок включён: Материалы" }).click();
  await expect(block(page, "Материалы")).toContainText("Line set");

  // the second option: a copy without equipment
  await page.getByRole("button", { name: "Добавить вариант" }).click();
  await page.getByRole("button", { name: "Скопировать «Option 1»" }).click();
  await page.getByLabel("Название варианта").fill("Labor and materials only");
  await page.getByRole("switch", { name: "Блок включён: Оборудование" }).click();
  await expect(page.getByRole("tab", { name: "Labor and materials only $4,100.00" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Option 1 $15,300.00" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // a mistake on a tab that is not on the screen is brought to the screen
  await (await openLine(page, "Материалы", "Line set")).getByLabel("Цена, $").fill("abc");
  await page.getByRole("tab", { name: /Option 1/ }).click();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("tab", { name: /Labor and materials only/ })).toHaveAttribute("aria-selected", "true");
  await block(page, "Материалы").getByLabel("Цена, $").fill("50");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Смета №1" })).toBeVisible();
  const sheet = page.getByRole("article");
  const second = sheet.getByRole("region", { name: "Labor and materials only" });
  await expect(second).not.toContainText("condenser");
  await expect(second.getByRole("region", { name: "Warranty" })).toContainText("Term: 1 year");

  // right before sending: equipment without prices, materials not shown; the total stays
  await page.getByLabel("Оборудование").selectOption({ label: "без цен" });
  await expect(sheet.getByText("Qty: 8")).toBeVisible();
  await page.getByLabel("Материалы").selectOption({ label: "скрыто" });
  await expect(sheet.getByText("Line set")).toHaveCount(0);
  await expect(page.getByText("Клиент увидит итог $15,300.00, но цены только на $3,600.00.", { exact: false })).toBeVisible();
  await expect(sheet.getByText("The total is the full price of this project.", { exact: false })).toHaveCount(2);
  await page.getByRole("button", { name: "Получить ссылку" }).click();
  const link = await page.getByRole("textbox", { name: "Ссылка для клиента" }).inputValue();
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(link);
  await expect(guest.getByRole("list", { name: "Options" })).toContainText("$4,100.00");
  // what is hidden does not reach the customer at all
  const html = await guest.content();
  expect(html.includes("Outdoor condenser")).toBe(true);
  expect(html.match(/Line set|8,000\.00|800000|3,200\.00/)).toBeNull();
  await guest.context().close();

  // only the chosen option goes into the invoice, together with the choice of what is shown
  const option = page.getByRole("listitem").filter({ hasText: "Labor and materials only" }).filter({ has: page.getByText("Клиент выбрал этот вариант") });
  await option.getByText("Клиент выбрал этот вариант").click();
  await option.getByRole("button", { name: "Сразу выставить счёт" }).click();
  await expect(page.getByRole("heading", { name: "Счёт №1" })).toBeVisible();
  await expect(sheet).toContainText("Mini-Split Installation – New Construction");
  await expect(sheet).toContainText("$4,100.00");
  await expect(sheet).not.toContainText("condenser");
  await expect(sheet).not.toContainText("Line set");
  const stages = page.getByRole("navigation", { name: "Этапы документа" });
  await expect(stages.getByRole("link", { name: /Смета|Работа/ })).toHaveCount(2);
  await page.getByLabel("Материалы").selectOption({ label: "с ценами" });
  await expect(sheet.getByText("Line set")).toBeVisible();
  // the same form edits it, and comes back to the invoice; the lines of the block that is off are still there
  await page.getByRole("link", { name: "Изменить", exact: true }).click();
  await page.getByRole("switch", { name: "Блок включён: Оборудование" }).click();
  await expect(page.getByText("$15,300.00")).toBeVisible();
  await page.getByRole("switch", { name: "Блок включён: Оборудование" }).click();
  await (await openLine(page, "Материалы", "Line set")).getByLabel("Кол-во").fill("12");
  await page.getByRole("button", { name: "Сохранить", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Счёт №1" })).toBeVisible();
  await expect(sheet).toContainText("$4,200.00");
  await stages.getByRole("link", { name: /Работа/ }).click();
  await expect(page.getByText("Оборудование. Блок выключен", { exact: false })).toBeVisible();

  // the warranty is offered in the next document
  await page.goto("/jobs/new");
  await page.getByRole("switch", { name: "Блок включён: Гарантия" }).click();
  await (await plusIn(page, "Гарантия")).fill("test");
  await page.getByRole("option", { name: /Test labor warranty/ }).click();
  await expect(block(page, "Гарантия").getByLabel("Текст гарантии")).toHaveValue("Test text of the warranty.");
});
