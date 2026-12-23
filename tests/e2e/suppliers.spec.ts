import { expect, test } from "@playwright/test";
import { addCustomer, joinByLink, registerWithCompany } from "./helpers";

test("prices of several suppliers, the cheapest one in a job, a pick list for the technician", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Закупка");
  const { page: tech } = await joinByLink(browser, page, "Сотрудник", "Тимур");
  await page.goto("/price-book/new?kind=equipment");
  await page.getByLabel("Название").fill("Condenser 3 ton");
  await page.getByLabel("Цена, $").fill("2500");
  for (const [n, name, cost] of [[1, "North Supply", "1500"], [2, "South Supply", "1350.50"]] as const) {
    await page.getByRole("button", { name: "Добавить supply" }).click();
    await page.getByLabel(`Supply ${n}`).fill(name);
    await page.getByLabel(`Закупка, $ ${n}`).fill(cost);
  }
  await expect(page.getByText("Самая низкая", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("South Supply: $1,350.50, ещё 1")).toBeVisible();

  await addCustomer(page, { name: "Глеб" });
  await page.getByRole("link", { name: "Новая работа" }).click();
  const equipment = page.getByRole("group", { name: "Оборудование", exact: true });
  await equipment.getByRole("combobox", { name: "Найти или вписать оборудование" }).fill("cond");
  await page.getByRole("option", { name: /Condenser/ }).click();
  await expect(equipment.getByLabel("Supply", { exact: true })).toHaveValue("South Supply");
  await expect(equipment.getByRole("button", { name: /South Supply.*самая низкая/ })).toHaveAttribute("aria-pressed", "true");
  await equipment.getByRole("button", { name: /North Supply/ }).click();
  await expect(equipment.getByLabel("Закупка, $")).toHaveValue("1500");
  await equipment.getByRole("button", { name: /South Supply/ }).click();
  const material = page.getByRole("group", { name: "Материалы", exact: true });
  await material.getByRole("combobox", { name: "Найти или вписать материал" }).fill("Copper pipe");
  await page.getByRole("option", { name: "Добавить «Copper pipe»" }).click();
  await material.getByLabel("Кол-во").fill("20");
  await material.getByLabel("Цена, $").fill("5");
  await material.getByLabel("Supply", { exact: true }).fill("North Supply");
  await material.getByLabel("Закупка, $").fill("2");
  await material.getByRole("button", { name: "Сохранить в прайс" }).click();
  await page.getByRole("checkbox", { name: "Тимур" }).check();
  await page.getByRole("button", { name: "Сохранить", exact: true }).first().click();

  await page.getByRole("link", { name: "Список закупки" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["North Supply", "South Supply"]);
  await expect(page.getByText("$1,350.50")).toHaveCount(0);
  await page.getByRole("link", { name: "Показать закупочные цены" }).click();
  await expect(page.getByText("$1,390.50")).toBeVisible();

  await tech.goto(page.url());
  await expect(tech.getByText("Copper pipe")).toBeVisible();
  expect(await tech.content()).not.toContain("1,350.50");
  await tech.getByRole("button", { name: "Забрал: Copper pipe" }).click();
  await expect(tech.getByRole("button", { name: "Забрал: Copper pipe" })).toHaveAttribute("aria-pressed", "true");
  await tech.context().close();

  // the material went to its section of the price list together with the supplier
  await page.goto("/price-book?kind=material");
  await expect(page.getByText("North Supply: $2.00")).toBeVisible();
  // the home page counts the job
  await page.goto("/");
  await page.getByRole("link", { name: /1\s*Открытые работы/ }).click();
  await expect(page.getByText("1 работа, $2,600.00")).toBeVisible();
});
