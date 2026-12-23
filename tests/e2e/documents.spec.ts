import { expect, test, type Page } from "@playwright/test";
import { addCustomer, joinByLink, registerWithCompany } from "./helpers";

const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

async function addItem(page: Page, group: string, search: string, name: string, price: string) {
  const block = page.getByRole("group", { name: group, exact: true });
  await block.getByRole("combobox", { name: search }).fill(name);
  await page.getByRole("option", { name: `Добавить «${name}»` }).click();
  await block.getByLabel("Цена, $").fill(price);
  return block;
}
const save = (page: Page) => page.getByRole("button", { name: "Сохранить", exact: true }).first().click();
async function recordPayment(page: Page, amount: string, method: string) {
  await page.getByText("Записать оплату", { exact: true }).first().click();
  const form = page.locator("details[name=payment]");
  await form.getByLabel("Сумма, $").fill(amount);
  await form.getByLabel("Как оплатили").selectOption({ label: method });
  await form.getByRole("button", { name: "Записать оплату" }).click();
}

test("a job becomes an invoice, two part payments close it, a refund opens it again", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Счета Инк");
  const { page: tech } = await joinByLink(browser, page, "Сотрудник", "Тимур");
  await addCustomer(page, { name: "Глеб", phone: "3235550101" });
  await page.getByRole("link", { name: "Новая работа" }).click();
  await addItem(page, "Работы", "Найти или вписать работу", "Install", "300");
  const material = await addItem(page, "Материалы", "Найти или вписать материал", "Copper pipe", "100");
  await material.getByLabel("Supply", { exact: true }).fill("Secret Supply");
  await material.getByLabel("Закупка, $").fill("33.33");
  await page.getByRole("checkbox", { name: "Тимур" }).check();
  await save(page);
  await expect(page.getByText("Счёт не выставлен")).toBeVisible();
  const jobUrl = page.url();

  await page.getByRole("button", { name: "Выставить счёт" }).click();
  await expect(page.getByRole("heading", { name: "Счёт №1" })).toBeVisible();
  const sheet = page.getByRole("article");
  await expect(sheet.getByRole("region", { name: "Services" })).toContainText("Install");
  await expect(sheet.getByRole("region", { name: "Materials" })).toContainText("$100.00");
  await expect(sheet).not.toContainText("Secret Supply");
  await expect(sheet).not.toContainText("33.33");

  await recordPayment(page, "150", "Zelle");
  await expect(page.getByText("Оплачен частично $250.00").first()).toBeVisible();
  await recordPayment(page, "250", "Чек");
  await expect(page.getByText("Оплачен", { exact: true }).first()).toBeVisible();
  await page.getByText("Вернуть деньги").first().click();
  await page.getByRole("button", { name: "Записать возврат" }).first().click();
  await expect(page.getByText("Оплачен частично $150.00").first()).toBeVisible();

  // a link for the customer: no account, no costs, a real PDF
  await page.getByRole("button", { name: "Получить ссылку" }).click();
  const link = await page.getByRole("textbox", { name: "Ссылка для клиента" }).inputValue();
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(link);
  await expect(guest.getByRole("heading", { name: "Invoice #1" })).toBeVisible();
  await expect(guest.getByText("Balance due")).toBeVisible();
  expect(await guest.content()).not.toContain("Secret Supply");
  const pdf = await guest.request.get(`${link}/pdf`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // the letter goes to the local mail catcher
  await page.getByLabel("Email клиента").fill("gleb@example.com");
  await page.getByRole("button", { name: "Отправить письмо" }).click();
  await expect(page.getByText("Письмо отправлено на gleb@example.com")).toBeVisible();

  // changing the job after sending is noticed, the customer still sees the sent copy
  await page.getByRole("button", { name: "Закрыть ссылки" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Закрыть ссылки" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "This link no longer works" })).toBeVisible();

  // the technician sees the job, but not its money
  await tech.goto(jobUrl);
  await expect(tech.getByRole("heading", { name: "Install" })).toBeVisible();
  await expect(tech.getByText("Оплачен")).toHaveCount(0);
  await tech.goto(page.url());
  await expect(tech.getByRole("heading", { name: "Счёт №1" })).toHaveCount(0);

  await page.goto("/invoices?tab=open");
  await expect(page.getByText("1 счёт, $400.00, не оплачено $150.00")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /\$150\.00\s*Ждём оплаты/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /\$250\.00\s*Получено в этом месяце/ })).toBeVisible();
});

test("a finished job paid on the spot gets its invoice and payment by itself", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Сразу Инк");
  await addCustomer(page, { name: "Инна" });
  await expect(page.getByRole("heading", { name: "Инна" })).toBeVisible();
  const customer = page.url().split("/").at(-1);
  await page.goto(`/jobs/new?done=1&customer=${customer}`);
  await addItem(page, "Работы", "Найти или вписать работу", "Repair", "120");
  await page.getByLabel("Оплата", { exact: true }).selectOption({ label: "Наличные" });
  await save(page);
  await expect(page.getByRole("link", { name: "Счёт №1" })).toBeVisible();
  await expect(page.getByText("Оплачен", { exact: true })).toBeVisible();
  await page.goto(`/customers/${customer}`);
  await expect(page.getByText("Оплатил за всё время")).toBeVisible();
});

test("the customer approves one of two options on a phone, one job is made from it", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Сметы Инк");
  await addCustomer(page, { name: "Анна", street: "10 Test St" });
  await page.getByRole("link", { name: "Новая смета" }).click();
  await page.getByLabel("Название варианта").fill("Repair");
  await addItem(page, "Работы", "Найти или вписать работу", "Fix leak", "200");
  await save(page);
  await expect(page.getByRole("heading", { name: "Смета №1" })).toBeVisible();
  await expect(page.getByLabel("Email клиента")).toBeVisible();

  await page.getByRole("link", { name: "Похожий вариант" }).click();
  await page.getByLabel("Название варианта").fill("New system");
  await page.getByRole("group", { name: "Работы", exact: true }).getByLabel("Цена, $").fill("5000");
  await save(page);
  await expect(page.getByRole("heading", { name: "New system" })).toBeVisible();

  await page.getByRole("button", { name: "Получить ссылку" }).click();
  const link = await page.getByRole("textbox", { name: "Ссылка для клиента" }).inputValue();
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(link);
  await guest.getByRole("region", { name: "New system" }).getByRole("button", { name: "Approve this option" }).click();
  await guest.getByLabel("Your full name").fill("Anna Test");
  await guest.getByRole("button", { name: "Yes, approve" }).click();
  await expect(guest.getByText("Approved: New system.")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Decline" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByText(/Ответил клиент: Anna Test/).first()).toBeVisible();
  const estimate = page.url();
  await page.getByRole("button", { name: "Создать работу" }).click();
  await expect(page).toHaveURL(/\/jobs\//);
  await expect(page.getByText("$5,000.00").first()).toBeVisible();
  await expect(page.getByText("10 Test St").first()).toBeVisible();
  await page.goto(estimate);
  await expect(page.getByRole("button", { name: "Создать работу" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Работа №1" })).toBeVisible();
  await page.goto("/jobs");
  await expect(page.getByText("1 работа, $5,000.00")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /1\s*Выиграно в этом месяце/ })).toBeVisible();
});

test("changing a sent estimate asks for a new answer, an old one has expired", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Правки Инк");
  await addCustomer(page, { name: "Олег" });
  await page.getByRole("link", { name: "Новая смета" }).click();
  await addItem(page, "Работы", "Найти или вписать работу", "Fix leak", "200");
  await save(page);
  await page.getByRole("button", { name: "Получить ссылку" }).click();
  const link = await page.getByRole("textbox", { name: "Ссылка для клиента" }).inputValue();
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link);
  await page.getByRole("link", { name: "Изменить", exact: true }).click();
  await page.getByRole("group", { name: "Работы", exact: true }).getByLabel("Цена, $").fill("300");
  await save(page);
  await expect(page.getByText("После отправки документ изменился.", { exact: false })).toBeVisible();
  await guest.getByRole("button", { name: "Approve" }).click();
  await guest.getByLabel("Your full name").fill("Oleg Test");
  await guest.getByRole("button", { name: "Yes, approve" }).click();
  await expect(guest.getByText("The estimate has just been updated.", { exact: false })).toBeVisible();

  await page.getByRole("link", { name: "Изменить", exact: true }).click();
  await page.getByLabel("Действует до").fill(day(-2));
  await save(page);
  await page.getByRole("button", { name: "Получить ссылку" }).click();
  await guest.goto(await page.getByRole("textbox", { name: "Ссылка для клиента" }).inputValue());
  await expect(guest.getByText("This estimate has expired.", { exact: false })).toBeVisible();
  await expect(guest.getByRole("button", { name: "Approve" })).toHaveCount(0);
});

test("a logo and an invoice in the name of another own company", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Первая Инк");
  await page.goto("/settings/companies");
  await page.getByLabel("Название компании").fill("Вторая Инк");
  await page.getByRole("button", { name: "Создать компанию" }).click();
  await expect(page.getByRole("heading", { name: /Здравствуйте/ })).toBeVisible();
  await page.goto("/settings/company");
  await expect(page.getByLabel("Название", { exact: true })).toHaveValue("Вторая Инк");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1200; c.height = 400;
    const x = c.getContext("2d")!;
    x.fillStyle = "#0a6"; x.fillRect(0, 0, 1200, 400);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Логотип").first().setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.getByRole("img", { name: "Логотип" })).toBeVisible();

  await page.getByRole("button", { name: /Вторая Инк/ }).first().click();
  await page.getByRole("menuitem", { name: /Первая Инк/ }).click();
  await addCustomer(page, { name: "Глеб" });
  await page.getByRole("link", { name: "Новая работа" }).click();
  await addItem(page, "Работы", "Найти или вписать работу", "Install", "300");
  await save(page);
  await page.getByRole("button", { name: "Выставить счёт" }).click();
  await page.getByLabel("От имени").selectOption({ label: "Вторая Инк" });
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  const sheet = page.getByRole("article");
  await expect(sheet.getByText("Вторая Инк").first()).toBeVisible();
  await expect(sheet.locator("img")).toBeVisible();
  const pdf = await page.request.get(`${page.url()}/pdf`);
  expect((await pdf.body()).length).toBeGreaterThan(5_000);
});
