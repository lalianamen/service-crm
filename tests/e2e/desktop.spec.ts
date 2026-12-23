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

test("a long page left at its bottom does not open the next one there", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Прокрутка");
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

test("a job is dragged onto its time, moved, and two at once get a warning", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Календарь");
  for (const name of ["Анна Первая", "Борис Второй"]) {
    await page.goto("/jobs/new");
    await page.getByRole("searchbox", { name: "Имя, телефон или адрес клиента" }).fill(name);
    await page.getByRole("button", { name: `Новый клиент «${name}»` }).click();
    await page.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Работа №/ })).toBeVisible();
  }
  await page.goto("/schedule?view=week&date=2027-03-10");
  const day = page.locator('[data-day="2027-03-10"]');
  const waiting = page.getByRole("region", { name: "Без даты" });
  // the grid starts at 7:00, an hour is 52 points tall
  await waiting.getByRole("listitem").filter({ hasText: "Анна Первая" }).dragTo(day, { targetPosition: { x: 40, y: 52 * 3 } });
  const anna = day.getByRole("link", { name: /Анна Первая/ });
  await expect(anna).toContainText("10:00");
  await expect(waiting.getByText("Анна Первая")).toHaveCount(0);
  await waiting.getByRole("listitem").filter({ hasText: "Борис Второй" }).dragTo(day, { targetPosition: { x: 40, y: 52 * 3.5 } });
  await expect(page.getByRole("status")).toContainText("в это же время есть: №1 Анна Первая, 10:00");
  await expect(day.getByRole("link", { name: /Борис Второй/ })).toContainText("10:30");

  // to another day, the same time
  await page.goto("/schedule?view=month&date=2027-03-10");
  await page.locator('[data-day="2027-03-10"]').getByRole("link", { name: /Анна Первая/ }).dragTo(page.locator('[data-day="2027-03-12"]'));
  await expect(page.locator('[data-day="2027-03-12"]').getByRole("link", { name: /10:00 Анна Первая/ })).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-day="2027-03-12"]').getByRole("link", { name: /10:00 Анна Первая/ })).toBeVisible();
});
