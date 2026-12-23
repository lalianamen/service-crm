import { expect, test } from "@playwright/test";
import { addCustomer, fillSignup, newEmail, PASSWORD, register, registerWithCompany, joinByLink, signIn, totp } from "./helpers";

test("a signed-out visitor sees only the login page and returns where they were going", async ({ page }) => {
  await page.goto("/customers");
  await expect(page).toHaveURL(/\/login\?next=%2Fcustomers/);
  await page.getByRole("link", { name: "Создать аккаунт" }).click();
  await fillSignup(page, "Новый", newEmail());
  // no company yet, so the way to customers goes through creating one
  await expect(page.getByRole("heading", { name: "Создайте компанию" })).toBeVisible();
});

test("one person switches between two companies, customers stay apart", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Первая фирма");
  await addCustomer(page, { name: "Клиент Первой" });
  await expect(page.getByRole("heading", { name: "Клиент Первой" })).toBeVisible();
  const customerUrl = page.url();

  await page.goto("/settings/companies");
  await page.getByText("Компания с отдельной базой").click();
  await page.getByLabel("Название компании").last().fill("Вторая фирма");
  await page.getByRole("button", { name: "Создать компанию" }).click();
  await expect(page.getByRole("button", { name: /Вторая фирма/ })).toBeVisible();
  await expect(page.getByText("Добавьте первого клиента")).toBeVisible();
  await page.goto(customerUrl);
  await expect(page.getByText("Страница не найдена")).toBeVisible();

  await page.getByRole("button", { name: /Вторая фирма/ }).click();
  await page.getByRole("menuitem", { name: "Первая фирма" }).click();
  await expect(page.getByRole("button", { name: /Первая фирма/ })).toBeVisible();
  await page.goto(customerUrl);
  await expect(page.getByRole("heading", { name: "Клиент Первой" })).toBeVisible();
});

test("a stranger cannot open a customer of another company by its address", async ({ page, browser }) => {
  await registerWithCompany(page, "Тест", "Своя");
  await addCustomer(page, { name: "Секретный" });
  await expect(page.getByRole("heading", { name: "Секретный" })).toBeVisible();
  const stranger = await (await browser.newContext({ locale: "ru-RU" })).newPage();
  await registerWithCompany(stranger, "Чужой", "Чужая");
  await stranger.goto(page.url());
  await expect(stranger.getByText("Страница не найдена")).toBeVisible();
  await expect(stranger.getByText("Секретный")).toHaveCount(0);
});

test("an employee joins by link and sees neither customers nor settings of the company", async ({ page, browser }) => {
  await registerWithCompany(page, "Хозяин", "С сотрудником");
  await addCustomer(page, { name: "Закрытый" });
  await expect(page.getByRole("heading", { name: "Закрытый" })).toBeVisible();
  const customerPath = new URL(page.url()).pathname;
  const { page: employee, link } = await joinByLink(browser, page, "Сотрудник", "Техник");

  await expect(employee.getByRole("link", { name: "Клиенты" })).toHaveCount(0);
  for (const path of ["/customers", "/customers/new", customerPath, `${customerPath}/edit`, "/settings/team", "/settings/company", "/reports", "/price-book"]) {
    await employee.goto(path);
    await expect(employee.getByText("Страница не найдена"), path).toBeVisible();
    await expect(employee.getByText("Закрытый")).toHaveCount(0);
  }

  await employee.goto(link);
  await expect(employee.getByText("Ссылка не работает")).toBeVisible();
});

test("an administrator works with customers but cannot open the team; the owner removes them", async ({ page, browser }) => {
  await registerWithCompany(page, "Хозяин", "С администратором");
  const { page: admin } = await joinByLink(browser, page, "Администратор", "Помощник");
  await addCustomer(admin, { name: "От помощника" });
  await expect(admin.getByRole("heading", { name: "От помощника" })).toBeVisible();
  await admin.goto("/settings/team");
  await expect(admin.getByText("Страница не найдена")).toBeVisible();

  await page.goto("/settings/team");
  await page.getByRole("button", { name: "Убрать из компании" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Убрать из компании" }).click();
  await expect(page.getByText("Помощник")).toHaveCount(0);
  await admin.goto("/customers");
  await expect(admin.getByRole("heading", { name: "Создайте компанию" })).toBeVisible();
});

test("a forgotten password is replaced through the emailed link", async ({ page, request }) => {
  const email = await register(page, "Забывчивый");
  await page.getByRole("button", { name: "Выйти" }).click();
  await page.getByRole("link", { name: "Забыли пароль?" }).click();
  await expect(page.getByRole("heading", { name: "Восстановление пароля" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Отправить ссылку" }).click();
  await expect(page.getByText("Проверьте почту")).toBeVisible();

  // The local mail catcher from compose.yaml
  const mail = "http://127.0.0.1:54330/api/v1";
  let id = "";
  await expect(async () => {
    const found = await (await request.get(`${mail}/search?query=to:${email}`)).json();
    id = found.messages[0].ID;
  }).toPass();
  const { Text } = await (await request.get(`${mail}/message/${id}`)).json();
  const link = Text.match(/https?:\/\/\S+reset-password\S+/)[0];
  await page.goto(link);
  await page.getByLabel("Пароль").fill("Another-password-2");
  await page.getByRole("button", { name: "Сохранить пароль" }).click();
  await expect(page.getByText("Пароль изменён")).toBeVisible();

  await signIn(page, email);
  await expect(page.getByText("Неверный email или пароль")).toBeVisible();
  await signIn(page, email, "Another-password-2");
  await expect(page.getByRole("heading", { name: "Создайте компанию" })).toBeVisible();

  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
  await page.goto(link);
  await page.getByLabel("Пароль").fill("Third-password-3");
  await page.getByRole("button", { name: "Сохранить пароль" }).click();
  await expect(page.getByText("Ссылка устарела")).toBeVisible();
});

test("with sign-in by code on, the password alone is not enough", async ({ page }) => {
  const email = await registerWithCompany(page, "Осторожный", "Под защитой");
  await page.getByRole("link", { name: /Включите вход с кодом/ }).click();
  await page.locator("#password").fill("wrong-password");
  await page.getByRole("button", { name: "Настроить" }).click();
  await expect(page.getByText("Неверный пароль")).toBeVisible();
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Настроить" }).click();
  const secret = await page.locator("code").innerText();
  const spare = await page.getByRole("list", { name: /запасные коды/ }).getByRole("listitem").first().innerText();
  await page.getByLabel("Код из 6 цифр").fill(totp(secret));
  await page.getByRole("button", { name: "Включить" }).click();
  await expect(page.getByText("Вход с кодом включён")).toBeVisible();

  const signOut = async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Выйти" }).click();
    await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
  };
  await signOut();
  await signIn(page, email);
  await expect(page.getByRole("heading", { name: "Код с телефона" })).toBeVisible();
  // the password was right, but nothing opens yet
  await page.goto("/customers");
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();

  await signIn(page, email);
  await page.getByLabel("Код").fill("000000");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByText("Код не подошёл")).toBeVisible();
  await page.getByLabel("Код").fill(totp(secret));
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByRole("heading", { name: "Здравствуйте, Осторожный" })).toBeVisible();

  // a spare code works once
  await signOut();
  await signIn(page, email);
  await page.getByLabel("Код").fill(spare);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByRole("heading", { name: "Здравствуйте, Осторожный" })).toBeVisible();
  await signOut();
  await signIn(page, email);
  await page.getByLabel("Код").fill(spare);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByText("Код не подошёл")).toBeVisible();
});

test("guessing a password is stopped", async ({ page }) => {
  const email = newEmail();
  for (let i = 0; i < 10; i++) {
    await signIn(page, email, `guess-number-${i}`);
    await expect(page.getByText("Неверный email или пароль")).toBeVisible();
  }
  await signIn(page, email, "guess-number-11");
  await expect(page.getByText("Слишком много попыток")).toBeVisible();
});
