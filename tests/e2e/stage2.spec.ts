import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { addCustomer, joinByLink, registerWithCompany } from "./helpers";

const save = (page: Page) => page.getByRole("button", { name: "Сохранить", exact: true }).first().click();
async function addJob(page: Page, item: string, price: string) {
  await page.getByRole("link", { name: "Новая работа" }).click();
  await addItem(page, item, price);
}
async function addItem(page: Page, item: string, price: string) {
  const block = page.getByRole("group", { name: "Работы", exact: true });
  await block.getByRole("combobox").fill(item);
  await page.getByRole("option", { name: `Добавить «${item}»` }).click();
  await block.getByLabel("Цена, $").last().fill(price);
}
const photo = (page: Page) =>
  page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [3000, 1500];
    canvas.getContext("2d")!.fillRect(0, 0, 3000, 1500);
    const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), "image/png"));
    return [...new Uint8Array(await blob.arrayBuffer())];
  }).then((bytes) => ({ name: "Roof unit.png", mimeType: "image/png", buffer: Buffer.from(bytes) }));

test("photos and files: sent, shown only to those who may see them, removed", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Фото");
  const { page: tech } = await joinByLink(browser, page, "Сотрудник", "Тимур");
  await addCustomer(page, { name: "Глеб" });
  await addJob(page, "Install fan", "300");
  await page.getByRole("checkbox", { name: "Тимур" }).check();
  await save(page);
  await expect(page.getByRole("heading", { level: 1, name: "Install fan" })).toBeVisible();

  await tech.goto(page.url());
  await tech.getByLabel("Фото до", { exact: true }).setInputFiles(await photo(tech));
  const picture = tech.getByRole("region", { name: "До работы" }).getByRole("img", { name: "Roof unit.jpg" });
  await expect(picture).toBeVisible();
  // really drawn, so the link to the storage works
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480);

  await page.reload();
  await expect(page.getByRole("img", { name: "Roof unit.jpg" })).toBeVisible();
  await expect(page.getByText("Добавлен файл: Roof unit.jpg")).toBeVisible();
  await page.getByLabel("Файл", { exact: true }).setInputFiles({ name: "Permit.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") });
  await expect(page.getByRole("link", { name: "Permit.pdf" })).toBeVisible();
  await page.getByLabel("Файл", { exact: true }).setInputFiles({ name: "page.html", mimeType: "text/html", buffer: Buffer.from("<script>") });
  await expect(page.getByText("Такой файл не подходит")).toBeVisible();

  const address = await page.getByRole("link", { name: "Permit.pdf" }).getAttribute("href");
  expect(await (await page.request.get(address!)).text()).toBe("%PDF-1.4 test");
  const stranger = await (await browser.newContext({ locale: "ru-RU" })).newPage();
  await registerWithCompany(stranger, "Чужой", "Чужая");
  expect((await stranger.request.get(address!)).status()).toBe(404);
  await stranger.context().close();

  // the technician removes only what they added
  await tech.reload();
  await expect(tech.getByRole("button", { name: "Удалить файл" })).toHaveCount(1);
  await tech.getByRole("button", { name: "Удалить файл" }).click();
  await tech.getByRole("dialog").getByRole("button", { name: "Удалить файл" }).click();
  await expect(tech.getByRole("img", { name: "Roof unit.jpg" })).toHaveCount(0);
  await expect(tech.getByRole("link", { name: "Permit.pdf" })).toBeVisible();
  await tech.context().close();
});

test("an object of the customer, a template and a return under warranty", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Шаблоны");
  await addCustomer(page, { name: "Вера", street: "5 Test Ct" });
  await addJob(page, "Tune up", "150");
  await page.getByLabel("Что ремонтируем").selectOption({ label: "Новый объект" });
  await page.getByLabel("Что это").fill("Roof unit");
  await page.getByLabel("Год").fill("2015");
  await page.getByText("Название, заметка, скидка, налог").click();
  await page.getByLabel("Метки").fill("attic, urgent");
  await save(page);
  await expect(page.getByText("Roof unit, 2015")).toBeVisible();
  await expect(page.getByText("urgent", { exact: true }).first()).toBeVisible();
  await page.getByLabel("Название шаблона").fill("Spring visit");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByText("Сохранено")).toBeVisible();

  await page.getByRole("link", { name: "Повторный визит по гарантии" }).click();
  await expect(page.getByText("Повторный визит по гарантии к работе №1.")).toBeVisible();
  await expect(page.getByLabel("Что ремонтируем").locator("option:checked")).toHaveText("Roof unit");
  await save(page);
  await expect(page.getByRole("link", { name: "Первая работа: №1" })).toBeVisible();
  await page.getByRole("link", { name: "Первая работа: №1" }).click();
  await expect(page.getByRole("link", { name: "Повторный визит: №2" })).toBeVisible();

  await page.goto("/jobs/new");
  await page.getByLabel("Готовый набор позиций").selectOption({ label: "Spring visit" });
  await expect(page.getByRole("group", { name: "Работы", exact: true }).getByLabel("Название")).toHaveValue("Tune up");
  await expect(page.getByRole("group", { name: "Работы", exact: true }).getByLabel("Цена, $")).toHaveValue("150");

  // filters, a saved set of them and the file
  await page.goto("/jobs");
  await page.getByText("Фильтры").click();
  await page.getByLabel("Сумма от, $").fill("100");
  await page.getByRole("button", { name: "Показать" }).click();
  await expect(page.getByText("1 работа, $150.00")).toBeVisible();
  await page.getByLabel("Название набора").fill("Крупные");
  await page.getByRole("button", { name: "Сохранить фильтры" }).click();
  await expect(page.getByRole("link", { name: "Крупные" })).toBeVisible();
  await page.goto("/jobs");
  await page.getByRole("link", { name: "Крупные" }).click();
  await expect(page.getByText("1 работа, $150.00")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Скачать список" }).click();
  const file = await readFile(await (await download).path(), "utf8");
  expect(file).toContain("Вера");
  expect(file.trim().split("\r\n")).toHaveLength(2);
});

test("the price list from a file, a change of all prices, categories", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Прайс");
  await page.goto("/price-book?kind=material");
  await page.getByRole("link", { name: "Загрузить из файла" }).click();
  const csv = "Item,Sell,Категория\nCopper pipe,$12.50,Copper\nTape,3,\nBroken,abc,\n";
  await page.getByLabel("Файл CSV или Excel (.xlsx)").setInputFiles({ name: "price.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  // a foreign header is not guessed, our own is recognised
  await expect(page.getByLabel("Название")).toHaveValue("-1");
  await expect(page.getByLabel("Категория")).toHaveValue("2");
  await page.getByLabel("Название").selectOption({ label: "Item" });
  await page.getByLabel("Цена").selectOption({ label: "Sell" });
  await expect(page.getByText("Пропустим 1 строку")).toBeVisible();
  await page.getByRole("button", { name: "Загрузить 2 позиции" }).click();
  await expect(page.getByText("Добавлено: 2, обновлено: 0.")).toBeVisible();

  await page.goto("/price-book/change?kind=material");
  await page.getByLabel("На сколько процентов").fill("10");
  await page.getByLabel("Округлить до").selectOption({ label: "цента" });
  await page.getByRole("button", { name: "Показать новые цены" }).click();
  await expect(page.getByText("$12.50 → $13.75")).toBeVisible();
  await page.getByRole("button", { name: "Изменить 2 цены" }).click();
  await expect(page.getByRole("link", { name: /Copper pipe.*\$13\.75/ })).toBeVisible();

  await page.getByRole("link", { name: "Категории" }).click();
  await page.getByLabel("Категория: Copper").fill("Copper parts");
  await page.getByRole("button", { name: "Сохранить" }).first().click();
  await expect(page.getByText("Сохранено")).toBeVisible();
  await page.goto("/price-book?kind=material");
  await expect(page.getByRole("link", { name: /Copper pipe.*Copper parts/ })).toBeVisible();
});

test("two cards of one customer become one", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Слияние");
  await addCustomer(page, { name: "Дубль", phone: "7475550122" });
  await expect(page.getByRole("heading", { name: "Дубль" })).toBeVisible();
  await addJob(page, "Old job", "50");
  await save(page);
  await expect(page.getByRole("heading", { level: 1, name: "Old job" })).toBeVisible();
  await addCustomer(page, { name: "Мария", street: "9 Main St" });
  await page.getByRole("link", { name: "Объединить с другим" }).click();
  await page.getByLabel("Поиск второй карточки").fill("747555");
  await page.getByRole("main").getByRole("button", { name: "Найти" }).click();
  await page.getByRole("link", { name: /Дубль/ }).click();
  await page.getByRole("button", { name: "Объединить" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Объединить" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Мария" })).toBeVisible();
  await expect(page.getByText("(747) 555-0122")).toBeVisible();
  await expect(page.getByRole("link", { name: /Old job/ })).toBeVisible();
  await expect(page.getByText("Присоединена карточка: Дубль")).toBeVisible();
});
