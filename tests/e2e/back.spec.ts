import { expect, test } from "@playwright/test";
import { walkBack } from "./back-pages";
import { addCustomer, registerWithCompany } from "./helpers";

test("every inner page has the way back in one place", async ({ page }) => {
  await walkBack(page);
});

test("leaving a form asks only when something typed would be lost", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Несохранённое");
  await addCustomer(page, { name: "Анна Примерова", phone: "3235550100" });
  await expect(page.getByRole("heading", { level: 1, name: "Анна Примерова" })).toBeVisible();
  const customer = page.url();
  const back = page.getByRole("banner").getByRole("link", { name: "Назад", exact: true });
  const question = page.getByRole("dialog", { name: "Уйти без сохранения?" });
  const name = page.getByLabel("Имя", { exact: true });

  // nothing typed: no question
  await page.goto(`${customer}/edit`);
  await back.click();
  await expect(page).toHaveURL(customer);

  await page.goto(`${customer}/edit`);
  await page.waitForLoadState("networkidle");
  await name.fill("Анна Другая");
  await back.click();
  await question.getByRole("button", { name: "Остаться" }).click();
  await expect(name).toHaveValue("Анна Другая");
  await page.getByRole("link", { name: "Отмена" }).click();
  await question.getByRole("button", { name: "Уйти", exact: true }).click();
  await expect(page).toHaveURL(customer);
  await expect(page.getByRole("heading", { level: 1, name: "Анна Примерова" })).toBeVisible();

  // a form of the settings: a refusal is still unsaved, a success is not
  await page.goto("/settings/company");
  await page.getByLabel("Налог по умолчанию, %").fill("120");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Проверьте заполненные поля")).toBeVisible();
  await back.click();
  await question.getByRole("button", { name: "Остаться" }).click();
  await page.getByLabel("Налог по умолчанию, %").fill("9,5");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Сохранено")).toBeVisible();
  await back.click();
  await expect(page).toHaveURL("/settings");

  // a new job keeps its draft on the phone: no question, and it is there again
  await page.goto("/jobs/new");
  const search = page.getByRole("searchbox", { name: "Имя, телефон или адрес клиента" });
  await search.fill("Борис Примеров");
  await page.getByRole("button", { name: "Новый клиент «Борис Примеров»" }).click();
  await back.click();
  await expect(page).toHaveURL("/jobs");
  await page.goto("/jobs/new");
  await expect(page.getByLabel("Имя или компания")).toHaveValue("Борис Примеров");
});

test("back returns to the list with the same filter", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Фильтр");
  await addCustomer(page, { name: "Анна Примерова" });
  await expect(page.getByRole("heading", { level: 1, name: "Анна Примерова" })).toBeVisible();
  await page.goto("/customers?q=Анна");
  await page.getByRole("main").getByRole("link", { name: /Анна Примерова/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Анна Примерова" })).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Назад", exact: true }).click();
  await expect(page).toHaveURL(/\/customers\?q=/);
});
