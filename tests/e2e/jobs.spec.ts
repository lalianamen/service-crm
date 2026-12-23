import { expect, test, type Page } from "@playwright/test";
import { addCustomer, joinByLink, registerWithCompany } from "./helpers";

const block = (page: Page, name: "Работы" | "Оборудование" | "Материалы") => page.getByRole("group", { name, exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Сохранить", exact: true }).click();

async function addTyped(page: Page, name: "Работы" | "Оборудование" | "Материалы", item: string, price: string) {
  const search = block(page, name).getByRole("combobox");
  await search.fill(item);
  await page.getByRole("option", { name: `Добавить «${item}»` }).click();
  const row = block(page, name).getByRole("listitem").last();
  await expect(row.getByLabel("Цена, $")).toBeFocused();
  await row.getByLabel("Цена, $").fill(price);
  return row;
}

test("three blocks, a new item is offered for its section of the price list", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Три блока");
  await addCustomer(page, { name: "Анна", phone: "3235550100", street: "100 Test Ave" });
  await page.getByRole("link", { name: "Новая работа" }).click();
  // the only address of a homeowner is filled in
  await expect(page.getByLabel("Улица и дом")).toHaveValue("100 Test Ave");

  const service = await addTyped(page, "Работы", "Replace capacitor", "180");
  await expect(service.getByText("Этой позиции нет в прайсе.")).toBeVisible();
  await service.getByRole("button", { name: "Сохранить в прайс" }).click();
  await expect(service.getByText("Сохранится в прайс, раздел «Работы»")).toBeVisible();
  const equipment = await addTyped(page, "Оборудование", "Condenser 3 ton", "2500");
  await equipment.getByRole("button", { name: "Сохранить в прайс" }).click();
  const material = await addTyped(page, "Материалы", "Copper pipe", "12.50");
  await material.getByRole("button", { name: "Сохранить в прайс" }).click();
  await material.getByLabel("Кол-во").fill("4");
  await expect(page.getByText("$2,730.00").last()).toBeVisible();
  await save(page);

  await expect(page.getByRole("heading", { level: 1, name: "Replace capacitor" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Оборудование" })).toContainText("Condenser 3 ton");
  await expect(page.getByRole("region", { name: "Материалы" })).toContainText("$50.00");
  for (const [kind, name] of [["service", "Replace capacitor"], ["equipment", "Condenser 3 ton"], ["material", "Copper pipe"]]) {
    await page.goto(`/price-book?kind=${kind}`);
    await expect(page.getByRole("main").getByText(name)).toBeVisible();
    await expect(page.getByText("1 позиция", { exact: true })).toBeVisible();
  }

  // next time it is found in its own block only, and a changed price can go back to the price list
  await page.goto("/jobs/new");
  await block(page, "Материалы").getByRole("combobox").fill("capac");
  await expect(page.getByRole("option", { name: "Добавить «capac»" })).toBeVisible();
  await expect(page.getByRole("option", { name: /Replace capacitor/ })).toHaveCount(0);
  await block(page, "Материалы").getByRole("combobox").fill("");
  await block(page, "Работы").getByRole("combobox").fill("capac");
  await page.getByRole("option", { name: /Replace capacitor/ }).click();
  const row = block(page, "Работы").getByRole("listitem").first();
  await expect(row.getByLabel("Цена, $")).toHaveValue("180");
  await row.getByLabel("Цена, $").fill("220");
  await expect(row.getByText("В прайсе $180.00.")).toBeVisible();
  await row.getByRole("button", { name: "Обновить цену в прайсе" }).click();
  await page.getByRole("searchbox", { name: "Имя, телефон или адрес клиента" }).fill("Анна");
  await page.getByRole("button", { name: /^Анна/ }).click();
  await save(page);
  await expect(page.getByRole("heading", { level: 1, name: "Replace capacitor" })).toBeVisible();
  await page.goto("/price-book?kind=service");
  await expect(page.getByRole("main").getByText("$220.00")).toBeVisible();
});

test("a finished job: a new customer, one line and a price", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Быстро");
  await page.getByRole("button", { name: "Создать" }).click();
  await page.getByRole("menuitem", { name: "Выполненная работа" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Выполненная работа" })).toBeVisible();
  await save(page);
  await expect(page.getByText("Выберите клиента или впишите нового")).toBeVisible();

  await page.getByRole("searchbox", { name: "Имя, телефон или адрес клиента" }).fill("Борис Примеров");
  await page.getByRole("button", { name: "Новый клиент «Борис Примеров»" }).click();
  await page.getByLabel("Телефон клиента").fill("8185550142");
  await addTyped(page, "Работы", "Clean drain", "95");
  await page.getByLabel("Когда закончили").fill("2026-01-10T15:30");

  // nothing is lost with a closed tab
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByText("Восстановлен черновик")).toBeVisible();
  await expect(page.getByLabel("Телефон клиента")).toHaveValue("8185550142");
  await expect(block(page, "Работы").getByLabel("Цена, $")).toHaveValue("95");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await save(page);

  await expect(page.getByRole("heading", { level: 1, name: "Clean drain" })).toBeVisible();
  await expect(page.getByText("Завершена", { exact: true })).toBeVisible();
  await expect(page.getByText(/10 янв/).first()).toBeVisible();
  await page.goto("/jobs/new?done=1");
  await expect(page.getByText("Восстановлен черновик")).toHaveCount(0);
  await page.goto("/jobs?tab=completed");
  await page.getByRole("link", { name: /Clean drain/ }).click();
  await page.getByRole("link", { name: "Борис Примеров" }).click();
  await expect(page.getByRole("link", { name: /Clean drain/ })).toBeVisible();
});

test("a business chooses the place of each job, the office is only offered", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Места");
  await page.goto("/customers/new");
  await page.getByText("Компания", { exact: true }).first().click();
  await page.getByRole("textbox", { name: "Компания" }).fill("Landlord LLC");
  await page.getByLabel("Улица и дом").fill("500 Office Blvd");
  await save(page);
  await page.getByRole("link", { name: "Новая работа" }).click();
  await expect(page.getByRole("button", { name: /500 Office Blvd.*офис, не место работ/ })).toBeVisible();
  await expect(page.getByLabel("Улица и дом")).toHaveValue("");
  await page.getByLabel("Улица и дом").fill("7 Site St");
  await addTyped(page, "Работы", "Inspect", "50");
  await save(page);
  await expect(page.getByText("7 Site St").first()).toBeVisible();
  await page.getByRole("link", { name: "Landlord LLC" }).click();
  await page.getByRole("link", { name: "Новая работа" }).click();
  await page.getByRole("button", { name: "7 Site St" }).click();
  await expect(page.getByLabel("Улица и дом")).toHaveValue("7 Site St");
});

test("steps, undo, edit with exact history, delete and restore", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Шаги");
  await addCustomer(page, { name: "Вера" });
  await page.getByRole("link", { name: "Новая работа" }).click();
  await addTyped(page, "Работы", "Replace capacitor", "180");
  await save(page);
  await page.getByRole("button", { name: /^Начал/ }).click();
  await expect(page.getByText("В работе", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Завершил/ }).first().click();
  await expect(page.getByText("Завершена", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Отменить последний шаг" }).click();
  await expect(page.getByText("В работе", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Изменить" }).click();
  await page.getByLabel("Цена, $").fill("220");
  await page.getByLabel("Скидка", { exact: true }).fill("20");
  await save(page);
  await expect(page.getByText("Цена: $180.00 → $220.00")).toBeVisible();
  await expect(page.getByText("Итог: $180.00 → $200.00")).toBeVisible();

  await page.getByRole("button", { name: "Удалить" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await expect(page.getByText("Работа удалена").first()).toBeVisible();
  await page.getByRole("button", { name: "Восстановить" }).click();
  await expect(page.getByRole("link", { name: "Изменить" })).toBeVisible();
});

test("a technician sees the given job without its cost", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Сотрудники");
  const { page: tech } = await joinByLink(browser, page, "Сотрудник", "Тимур");
  await addCustomer(page, { name: "Глеб", phone: "3105550123", street: "5 Test Ct" });
  await page.getByRole("link", { name: "Новая работа" }).click();
  const row = await addTyped(page, "Работы", "Install fan", "300");
  await row.getByText("Описание, себестоимость, подпункты").click();
  await row.getByLabel("Себестоимость, $").fill("123.45");
  await page.getByRole("checkbox", { name: "Тимур" }).check();
  await save(page);
  await expect(page.getByText("$176.55")).toBeVisible();

  await tech.goto("/");
  await tech.getByRole("link", { name: /Install fan/ }).click();
  await expect(tech.getByRole("link", { name: /Позвонить/ })).toHaveAttribute("href", "tel:3105550123");
  await expect(tech.getByText("Прибыль до налога")).toHaveCount(0);
  await expect(tech.getByRole("link", { name: "Изменить" })).toHaveCount(0);
  const answer = await (await tech.request.get(tech.url())).text();
  expect(answer).toContain("Install fan");
  expect(answer).not.toMatch(/123\.45|12345|176\.55/);
  await tech.getByRole("button", { name: /^Выехал/ }).click();
  await expect(tech.getByRole("button", { name: "Отменить последний шаг" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Выехал", { exact: true }).first()).toBeVisible();
  // pages of the owner stay closed
  await tech.goto(page.url() + "/edit");
  await expect(tech.getByLabel("Цена, $")).toHaveCount(0);
  await tech.goto("/price-book");
  await expect(tech.getByText("Install fan")).toHaveCount(0);
  await tech.context().close();
});

test("a save faster than the connection still keeps the address of the customer", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Медленный интернет");
  await addCustomer(page, { name: "Анна", street: "10 Test St" });
  await page.getByRole("link", { name: "Новая работа" }).waitFor();
  // the first question of the form, the places of the customer, is answered late
  let asked = 0;
  await page.route("**/jobs/new*", async (route) => {
    if (route.request().method() === "POST" && !asked++) await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.getByRole("link", { name: "Новая работа" }).click();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Работа №1/ })).toBeVisible();
  await expect(page.getByText("10 Test St").first()).toBeVisible();
});
