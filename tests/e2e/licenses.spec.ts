import { expect, test, type Page } from "@playwright/test";
import { addCustomer, addTyped, joinByLink, registerWithCompany } from "./helpers";

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const save = (page: Page) => page.getByRole("button", { name: "Сохранить", exact: true }).click();

test("a license is printed, insurance until it is hidden or has ended, the end of a term is on the home page", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Бумаги");
  await addCustomer(page, { name: "Анна", phone: "3235550100" });
  await expect(page.getByRole("link", { name: "Новая смета" })).toBeVisible();
  const customer = page.url();
  await page.goto("/settings");
  await page.getByRole("link", { name: /Лицензии, страховки, бонды/ }).click();
  await page.getByRole("link", { name: "Добавить лицензию: Бумаги" }).click();
  await save(page);
  await expect(page.getByText("Впишите хотя бы название или номер")).toBeVisible();
  await page.getByLabel("Номер", { exact: true }).fill("0001112");
  await page.getByLabel("Класс").fill("C-20");
  await expect(page.getByRole("checkbox", { name: /Показывать клиенту/ })).toBeChecked();
  await save(page);
  await expect(page).toHaveURL("/settings/licenses");
  await expect(page.getByText("C-20, №0001112")).toBeVisible();

  await page.getByRole("link", { name: "Добавить страховку: Бумаги" }).click();
  await page.getByLabel("Название", { exact: true }).fill("General Liability");
  await page.getByLabel("Страховая компания").fill("Test Insurance");
  await page.getByLabel("Лимит, $").fill("1000000");
  await page.getByLabel("Начало", { exact: true }).fill(soon(0));
  await page.getByLabel("Действует до").fill(soon(-3));
  await save(page);
  await expect(page.getByText("Дата окончания раньше даты начала")).toBeVisible();
  await page.getByLabel("Действует до").fill(soon(20));
  await expect(page.getByRole("checkbox", { name: /Показывать клиенту/ })).toBeChecked();
  await save(page);
  await expect(page).toHaveURL("/settings/licenses");

  await page.getByRole("link", { name: "Добавить сертификат: Тест" }).click();
  await expect(page.getByLabel("Название", { exact: true })).toHaveValue("EPA 608");
  await page.getByLabel("Тип", { exact: true }).fill("Universal");
  await save(page);
  await expect(page).toHaveURL("/settings/licenses");
  await page.goto("/settings/team");
  await expect(page.getByText("EPA 608, Universal")).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Проверьте сроки.*General Liability, Бумаги: до/ })).toBeVisible();

  await page.goto(customer);
  await page.getByRole("link", { name: "Новая смета" }).click();
  await addTyped(page, "Работы", "Installation", "5000");
  await save(page);
  await expect(page.getByText("License #0001112 (C-20)", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/^General Liability, Test Insurance, valid until /)).toBeVisible();
  await expect(page.getByText(/1,000,000/)).toHaveCount(0);
  await expect(page.getByText(/Номер лицензии не указан/)).toHaveCount(0);
  const estimate = page.url();

  await page.goto("/settings/licenses");
  await page.getByRole("link", { name: /General Liability/ }).click();
  await page.getByRole("checkbox", { name: /Показывать клиенту/ }).uncheck();
  await save(page);
  await expect(page).toHaveURL("/settings/licenses");
  await page.goto(estimate);
  await expect(page.getByText("License #0001112 (C-20)", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Test Insurance/)).toHaveCount(0);

  // ended: the customer does not see it, the owner is told
  await page.goto("/settings/licenses");
  await page.getByRole("link", { name: /General Liability/ }).click();
  await page.getByRole("checkbox", { name: /Показывать клиенту/ }).check();
  await page.getByLabel("Начало", { exact: true }).fill(soon(-400));
  await page.getByLabel("Действует до").fill(soon(-35));
  await save(page);
  await expect(page).toHaveURL("/settings/licenses");
  await page.goto("/");
  await expect(page.getByRole("link", { name: /General Liability, Бумаги: срок вышел/ })).toBeVisible();
  await page.goto(estimate);
  await expect(page.getByRole("heading", { name: "Смета №1" })).toBeVisible();
  await expect(page.getByText(/Test Insurance/)).toHaveCount(0);

  await page.goto("/settings/licenses");
  await page.getByRole("link", { name: /General Liability/ }).click();
  await page.getByRole("button", { name: "Удалить" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await expect(page).toHaveURL("/settings/licenses");
  await expect(page.getByText("General Liability")).toHaveCount(0);

  const { page: technician } = await joinByLink(browser, page, "Сотрудник", "Борис");
  await technician.goto("/settings");
  await expect(technician.getByText("Лицензии, страховки, бонды")).toHaveCount(0);
  await technician.goto("/settings/licenses");
  await expect(technician.getByText("0001112")).toHaveCount(0);
});
