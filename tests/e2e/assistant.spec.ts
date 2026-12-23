import { expect, test } from "@playwright/test";
import { addCustomer, registerWithCompany } from "./helpers";

test("a few words become a draft, and only the person puts it into the job", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Помощник");
  await page.goto("/price-book/new?kind=service");
  await page.getByLabel("Название").first().fill("Replace fan motor");
  await page.getByLabel(/^Цена/).first().fill("180");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("main").getByText("Replace fan motor")).toBeVisible();
  await addCustomer(page, { name: "Анна", phone: "3235550100", street: "100 Test Ave" });
  await page.getByRole("link", { name: "Новая работа" }).click();

  const words = page.getByLabel("Что сделали или что нужно сделать");
  await words.fill("молчи");
  await page.getByRole("button", { name: "Составить черновик" }).click();
  await expect(page.getByText("Помощник сейчас не ответил.")).toBeVisible();

  await words.fill("поменял мотор вентилятора, 4 соединителя, проверил");
  await page.getByRole("button", { name: "Составить черновик" }).click();
  const draft = page.getByRole("region", { name: "Черновик, проверьте" });
  await expect(draft).toContainText("Condenser fan motor replacement");
  await expect(draft).toContainText("Перевод: Заменили мотор вентилятора конденсатора и проверили работу.");
  await expect(draft).toContainText("Есть в прайсе, $180.00");
  await expect(draft).toContainText("Вы этого не говорили, проверьте: XR14");
  await expect(draft).toContainText("Модель мотора");
  // nothing is in the form yet
  const services = page.getByRole("group", { name: "Работы", exact: true });
  const materials = page.getByRole("group", { name: "Материалы", exact: true });
  await expect(services.getByRole("listitem")).toHaveCount(0);
  await draft.getByRole("button", { name: "Добавить в форму" }).click();
  await expect(services.getByRole("listitem")).toContainText("$180.00");
  await expect(materials.getByRole("listitem")).toHaveCount(2);
  await expect(materials.getByRole("listitem").first()).toContainText("нет цены");
  await expect(materials.getByRole("listitem").last().getByRole("button")).toContainText("4");

  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Condenser fan motor replacement" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Что сделано, для клиента" }).or(page.getByText("Replaced the condenser fan motor and tested the unit."))).toBeVisible();

  // the other test server has no key: everything works, without the assistant
  await page.goto("http://127.0.0.1:3101/jobs/new");
  await expect(services.getByRole("button", { name: "Добавить работу" })).toBeVisible();
  await expect(words).toHaveCount(0);
});
