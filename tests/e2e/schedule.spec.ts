import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { addCustomer, joinByLink, registerWithCompany } from "./helpers";

const csv = (rows: string[][]) => Buffer.from(rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n"));

test("a visit is planned from the phone, shows on the home page and only to its people", async ({ page, browser }) => {
  await registerWithCompany(page, "Хозяин", "Визиты");
  const { page: tech } = await joinByLink(browser, page, "Сотрудник", "Мастер");
  await addCustomer(page, { name: "Анна Визит" });
  await page.getByRole("link", { name: "Новая работа" }).click();
  await page.getByLabel("Мастер").check();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Работа №1/ })).toBeVisible();

  await page.goto("/schedule?view=day");
  await page.getByRole("button", { name: "Назначить время" }).click();
  const dialog = page.getByRole("dialog");
  const today = (await dialog.getByLabel("Дата и время").inputValue()).slice(0, 10);
  await dialog.getByLabel("Дата и время").fill(`${today}T13:00`);
  await dialog.getByLabel("Сколько займёт").selectOption("90");
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await expect(dialog).toHaveCount(0);
  const visit = page.getByRole("link", { name: /Анна Визит/ }).filter({ visible: true });
  await expect(visit).toContainText("13:0014:30");
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Сегодня" })).toContainText("Анна Визит");

  // editing the job keeps its length, and the form names a visit at the same time
  await visit.first().click();
  await page.getByRole("link", { name: "Изменить" }).first().click();
  await expect(page.getByLabel("Сколько займёт")).toHaveValue("90");
  await page.goto("/jobs/new");
  // the robot may type before the page is ready to listen
  await expect(async () => {
    await page.getByLabel("Дата и время визита").fill("");
    await page.getByLabel("Дата и время визита").fill(`${today}T14:00`);
    await expect(page.getByText("В это время уже есть: №1 Анна Визит, 13:00")).toBeVisible({ timeout: 2000 });
  }).toPass();

  await tech.goto("/schedule?view=list");
  await expect(tech.getByRole("link", { name: /Анна Визит/ })).toBeVisible();
  await expect(tech.getByRole("button", { name: "Перенести" })).toHaveCount(0);
  await tech.goto("/reports");
  await expect(tech.getByText("Страница не найдена")).toBeVisible();

  await page.goto("/schedule?view=list");
  await page.getByRole("button", { name: "Перенести" }).click();
  await page.getByRole("button", { name: "Убрать из расписания" }).click();
  await expect(page.getByText("Визитов нет")).toBeVisible();
  await tech.goto("/schedule?view=list");
  await expect(tech.getByText("Визитов нет")).toBeVisible();
});

test("reports agree with invoices and payments, one search finds everything", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Отчётная");
  const load = async (kind: string, rows: string[][]) => {
    await page.goto("/settings/import");
    await page.getByLabel("Что в файле").selectOption({ label: kind });
    await page.getByLabel("Файл", { exact: true }).setInputFiles({ name: "x.csv", mimeType: "text/csv", buffer: csv(rows) });
    await page.getByRole("button", { name: "Проверить без записи" }).click();
    await page.getByRole("button", { name: "Загрузить", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Загружено" })).toBeVisible();
  };
  await load("Работы", [
    ["number", "name", "phone", "completed", "total", "tax", "source", "item_name", "item_kind", "quantity", "price", "item_cost"],
    ["501", "Анна Отчёт", "3235550101", "2026-01-15", "110", "10", "Yelp", "Install", "service", "1", "60", ""],
    ["501", "Анна Отчёт", "3235550101", "2026-01-15", "110", "10", "Yelp", "Motor", "equipment", "1", "40", "25"],
    ["502", "Борис Отчёт", "3235550102", "2026-02-20", "300", "", "", "Install", "service", "1", "300", ""],
    ["503", "Борис Отчёт", "3235550102", "2026-02-21", "0", "", "", "Warranty visit", "service", "1", "0", ""],
  ]);
  await load("Счета", [["number", "job_number", "date", "total"], ["701", "501", "2026-01-15", "110"], ["702", "502", "2026-02-20", "300"]]);
  await load("Оплаты", [["id", "invoice_number", "date", "amount", "method"], ["a", "701", "2026-01-20", "110", "Cash"], ["b", "702", "2026-03-01", "150", "Cash"], ["c", "702", "2026-03-05", "-30", "Cash"]]);

  await page.goto("/reports?from=2026-01-01&to=2026-03-31");
  const card = (name: string) => page.locator("dl > div").filter({ has: page.getByText(name, { exact: true }) });
  await expect(card("Начислено")).toContainText("$410.00");
  await expect(card("Получено")).toContainText("$230.00");
  // (110 + 300) / 2: the free visit does not count
  await expect(card("Средний чек")).toContainText("$205.00");
  await expect(card("Общий долг")).toContainText("$180.00");
  await page.getByText("Показать таблицей").click();
  await expect(page.getByRole("row", { name: /март 2026/ })).toContainText("$0.00$120.00");
  const panel = (name: string) => page.locator("section", { has: page.getByRole("heading", { name }) });
  // 100 and 300 without tax, 25 for the motor
  await expect(panel("Прибыль по работам").locator("tfoot")).toContainText("$400.00$25.00$375.00");
  await expect(panel("Откуда клиенты").getByRole("row", { name: /Yelp/ })).toContainText("$110.00");
  await expect(panel("Главные услуги").getByRole("row", { name: /Install/ })).toContainText("2$360.00");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Скачать CSV: Прибыль по работам" }).click()]);
  expect(readFileSync(await file.path(), "utf8")).toContain("501,Анна Отчёт,Install,2026-01-15,100,25,75");
  // the same debt as in the list of invoices
  await page.goto("/invoices?tab=open");
  await expect(page.getByText("$180.00").first()).toBeVisible();

  await page.goto("/customers");
  await expect(page.getByRole("link", { name: /Борис Отчёт/ })).toContainText("Долг $180.00");
  const search = page.getByRole("banner").getByRole("searchbox");
  await search.fill("702");
  await search.press("Enter");
  await expect(page.getByRole("region", { name: "Счета" }).getByRole("link", { name: /Борис Отчёт/ })).toBeVisible();
  await page.getByRole("banner").getByRole("searchbox").fill("555-0101");
  await page.getByRole("banner").getByRole("searchbox").press("Enter");
  await expect(page.getByRole("region", { name: "Клиенты" }).getByRole("link")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Работы" }).getByRole("link")).toHaveCount(1);
});
