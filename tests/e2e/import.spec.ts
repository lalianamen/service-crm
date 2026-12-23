import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { registerWithCompany } from "./helpers";

const csv = (rows: (string | number)[][]) => Buffer.from(rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",")).join("\n"));
async function load(page: Page, kind: string, rows: (string | number)[][] | Buffer, columns: Record<string, string> = {}) {
  await page.goto("/settings/import");
  await page.getByLabel("Что в файле").selectOption({ label: kind });
  await page.getByLabel("Файл", { exact: true }).setInputFiles({ name: `${kind}.csv`, mimeType: "text/csv", buffer: Buffer.isBuffer(rows) ? rows : csv(rows) });
  for (const [field, header] of Object.entries(columns)) await page.getByLabel(field, { exact: true }).selectOption({ label: header });
  await page.getByRole("button", { name: "Проверить без записи" }).click();
}
const run = async (page: Page) => {
  await page.getByRole("button", { name: "Загрузить", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Загружено" })).toBeVisible();
};
const report = (page: Page) => page.getByRole("status");

test("files of another program: a check, the import, equal sums, a second run and an undo", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Перенос Инк");
  await load(page, "Клиенты", [
    ["ID", "Client", "Mobile", "E-mail", "Full address"],
    ["c1", "Anna Test", "(323) 555-0101", "anna@example.com", "10 Test St, Los Angeles, CA 90001"],
    ["c2", "Customer", "", "", "11 Test St, Los Angeles, CA 90001"],
    ["c3", "Customer", "", "", "12 Test St, Los Angeles, CA 90001"],
    ["c4", "", "", "", ""],
  ], { "Код клиента в старой программе": "ID", "Имя клиента целиком": "Client", "Телефон": "Mobile", "Email": "E-mail", "Адрес одной строкой": "Full address" });
  await expect(page.getByText("Проверка: пока ничего не записано")).toBeVisible();
  await expect(report(page)).toContainText("Строки 5: нет имени, компании или телефона");
  await page.goto("/customers");
  await expect(page.getByText("Anna Test")).toHaveCount(0);
  await load(page, "Клиенты", [["ID", "Name"], ["c1", "Anna Test"]]);

  await load(page, "Клиенты", [
    ["customer_id", "name", "phone", "address"],
    ["c1", "Anna Test", "(323) 555-0101", "10 Test St, Los Angeles, CA 90001"], ["c2", "Customer", "", "11 Test St, Los Angeles, CA 90001"], ["c3", "Customer", "", "12 Test St, Los Angeles, CA 90001"],
  ]);
  await run(page);

  await load(page, "Работы", [
    ["Job #", "Customer", "Address", "Description", "Job status", "Completed at", "Job amount", "Tax"],
    ["164", "Anna Test", "", "Replace motor", "Complete rated", "03/05/2026 02:30 PM", "$924.28", "30.14"],
    ["165", "Customer", "12 Test St, Los Angeles, CA 90001", "Clean coil", "Complete unrated", "04/01/2026", "$150.00", ""],
    ["166", "Somebody New", "", "Visit", "Pro canceled", "", "$0.00", ""],
    ["x", "Anna Test", "", "", "", "", "$1", ""],
    ["167", "Anna Test", "", "", "", "", "one", ""],
  ], { "Номер": "Job #", "Имя клиента целиком": "Customer", "Адрес одной строкой": "Address", "Название или описание": "Description", "Статус": "Job status", "Дата завершения": "Completed at", "Сумма": "Job amount", "Налог, $": "Tax" });
  await expect(report(page)).toContainText("Суммы совпали");
  await expect(report(page)).toContainText("Строки 5: непонятный номер документа");
  await expect(report(page)).toContainText("Строки 6: непонятная сумма");
  await expect(report(page)).toContainText("$1,074.28");
  await run(page);

  await load(page, "Счета", [["number", "job number", "date", "due date", "total"], ["163", "164", "2026-03-05", "2026-03-19", "924.28"], ["164", "165", "2026-04-01", "", "150"], ["150", "", "2025-01-02", "", "80"]]);
  // the third has no job and no customer: it becomes a job of its own
  await expect(report(page)).toContainText("Работ создано по счетам1");
  await run(page);
  await load(page, "Оплаты", [["id", "invoice number", "date", "amount", "method"], ["p1", "163", "03/06/2026", "$500.00", "Check"], ["p2", "164", "04/01/2026", "$150.00", "Zelle"], ["p3", "164", "04/02/2026", "-$20.00", "Zelle"], ["p4", "999", "04/02/2026", "$5", "Cash"]]);
  await expect(report(page)).toContainText("Строки 5: не нашлась работа или счёт");
  await run(page);

  await page.goto("/settings/import");
  const now = page.locator("section", { has: page.getByRole("heading", { name: "Сейчас в CRM" }) });
  // 924.28 + 150 + 80 invoiced, 500 + 150 - 20 paid
  await expect(now).toContainText("Клиенты5");
  await expect(now).toContainText("Работы4");
  await expect(now).toContainText("Выставлено счетов на$1,154.28");
  await expect(now).toContainText("Получено$630.00");
  await expect(now).toContainText("Общий долг$524.28");

  // the same file again brings nothing new
  await load(page, "Оплаты", [["id", "invoice number", "date", "amount", "method"], ["p1", "163", "03/06/2026", "$500.00", "Check"]]);
  await expect(report(page)).toContainText("Уже загружены раньше1");
  await expect(page.getByRole("button", { name: "Загрузить", exact: true })).toHaveCount(0);

  // new numbers continue after the imported ones, two people called Customer stay two people
  await page.goto("/customers?q=Customer");
  await expect(page.getByRole("link", { name: /Customer/ })).toHaveCount(3);
  await page.goto("/customers?q=Anna");
  await page.getByRole("link", { name: /Anna Test/ }).click();
  await page.getByRole("link", { name: "Новая работа" }).click();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByText("Работа №168").first()).toBeVisible();

  // everything of the company can be taken out and read by the same import
  const [file] = await Promise.all([page.waitForEvent("download"), page.goto("/settings/backup").then(() => page.getByRole("link", { name: "Скачать мои данные" }).click())]);
  const tables = unzipSync(readFileSync(await file.path()));
  expect(Object.keys(tables)).toEqual(["customers.csv", "jobs.csv", "estimates.csv", "invoices.csv", "payments.csv"]);
  expect(strFromU8(tables["jobs.csv"])).toContain("Replace motor");
  expect(strFromU8(tables["payments.csv"])).toContain(",-20,");

  // an undo goes from the last file to the first
  await page.goto("/settings/import");
  const undo = async (kind: string) => {
    const item = page.getByRole("listitem").filter({ hasText: `${kind}:` });
    await item.getByRole("button", { name: "Отменить загрузку" }).click();
    await item.getByRole("button", { name: "Отменить загрузку" }).click();
    return item;
  };
  await expect((await undo("Работы")).getByRole("alert")).toContainText("К этим записям уже что-то добавлено");
  await expect((await undo("Оплаты")).getByText("Отменено", { exact: true })).toBeVisible();
  await expect((await undo("Счета")).getByText("Отменено", { exact: true })).toBeVisible();
  await expect(now).toContainText("Работы4");
  await expect(now).toContainText("Выставлено счетов на$0.00");
});

test("our own archive goes into another company unchanged", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Откуда Инк");
  await load(page, "Работы", [["number", "name", "title", "completed", "total", "item name", "item kind", "quantity", "price", "item cost"], ["10", "Oleg Test", "Install", "2026-02-01", "110", "Work", "service", "1", "100", ""], ["10", "Oleg Test", "Install", "2026-02-01", "110", "Pipe", "material", "2", "5", "3"]], { "Позиция: название": "item name", "Позиция: работа, оборудование или материал": "item kind", "Позиция: количество": "quantity", "Позиция: цена": "price", "Позиция: закупка": "item cost" });
  await run(page);
  await load(page, "Сметы", [["number", "name", "title", "status", "total"], ["7-1", "Oleg Test", "Repair", "won", "300"], ["7-2", "Oleg Test", "Replace", "declined", "3000"]]);
  await expect(report(page)).toContainText("Создано записей1");
  await run(page);
  const [file] = await Promise.all([page.waitForEvent("download"), page.goto("/settings/backup").then(() => page.getByRole("link", { name: "Скачать мои данные" }).click())]);
  const tables = unzipSync(readFileSync(await file.path()));

  const other = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ru-RU" })).newPage();
  await registerWithCompany(other, "Другой", "Куда Инк");
  for (const [kind, name] of [["Клиенты", "customers"], ["Работы", "jobs"], ["Сметы", "estimates"]]) {
    await load(other, kind, Buffer.from(tables[`${name}.csv`]), kind === "Клиенты" ? {} : { "Позиция: название": "item_name", "Позиция: цена": "price", "Позиция: количество": "quantity", "Позиция: работа, оборудование или материал": "item_kind", "Позиция: закупка": "cost" });
    if (kind !== "Клиенты") await expect(report(other)).toContainText("Суммы совпали");
    await run(other);
  }
  await other.goto("/estimates");
  await expect(other.getByText("№7, Repair")).toBeVisible();
  await expect(other.getByText("$300.00").first()).toBeVisible();
  await other.goto("/jobs");
  await other.getByRole("link", { name: /Oleg Test/ }).click();
  await expect(other.getByRole("region", { name: "Материалы" })).toContainText("Pipe 2 × $5.00");
});
