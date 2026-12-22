import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { useGoogle } from "./google";
import { PASSWORD, newEmail, register, registerWithCompany, signIn } from "./helpers";

const closed = "http://127.0.0.1:3101";
const account = (name: string, email = newEmail()) => ({ sub: randomUUID(), email, name });
const google = (page: Page) => page.getByRole("button", { name: "Продолжить с Google" });
const hello = (page: Page, name: string) => page.getByRole("heading", { name: `Здравствуйте, ${name}` });

async function signOut(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
}

test("one button registers with Google and signs in again", async ({ page }) => {
  await useGoogle(page, "cancel");
  await page.goto("/signup");
  await google(page).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);

  await useGoogle(page, account("Гугл"));
  await page.goto("/signup");
  await google(page).click();
  await page.getByLabel("Название компании").fill("Через Google");
  await page.getByRole("button", { name: "Создать компанию" }).click();
  await expect(hello(page, "Гугл")).toBeVisible();
  // there is no password to protect with a code
  await expect(page.getByRole("link", { name: /Включите вход с кодом/ })).toHaveCount(0);
  await page.goto("/settings/security");
  await expect(page.getByText("Вы входите через Google")).toBeVisible();

  await signOut(page);
  await page.goto("/customers");
  await google(page).click();
  await expect(page.getByRole("heading", { name: "Клиенты" })).toBeVisible();
});

test("with registration closed a stranger's Google account does not get in, an invited one does", async ({ page, browser }) => {
  await registerWithCompany(page, "Хозяин", "Только свои");
  const stranger = await (await browser.newContext({ locale: "ru-RU" })).newPage();
  await useGoogle(stranger, account("Чужой"));
  for (const path of ["/login", "/login?next=/invite/made-up"]) {
    await stranger.goto(closed + path);
    await google(stranger).click();
    await expect(stranger.getByText("Для этого аккаунта Google здесь нет доступа"), path).toBeVisible();
  }
  await stranger.goto(`${closed}/signup?setup=test-setup-token`);
  await expect(google(stranger)).toHaveCount(0);

  await page.goto("/settings/team");
  await page.getByRole("button", { name: "Создать ссылку" }).click();
  const link = await page.getByRole("textbox", { name: /Ссылка готова/ }).inputValue();
  await stranger.goto(closed + new URL(link).pathname);
  await google(stranger).click();
  await stranger.getByRole("button", { name: "Присоединиться" }).click();
  await expect(hello(stranger, "Чужой")).toBeVisible();
});

test("Google joins an account with a password only from its settings", async ({ page, browser }) => {
  const email = await registerWithCompany(page, "Парольный", "С паролем");
  const mine = account("Парольный", email);
  await signOut(page);
  await useGoogle(page, mine);
  await google(page).click();
  await expect(page.getByText("Аккаунт с этим email уже есть")).toBeVisible();

  await signIn(page, email);
  await expect(hello(page, "Парольный")).toBeVisible();
  await page.goto("/settings/security");
  const password = page.locator("#google-password");
  await password.fill("wrong-password");
  await page.getByRole("button", { name: "Подключить Google" }).click();
  await expect(page.getByText("Неверный пароль")).toBeVisible();
  await password.fill(PASSWORD);
  await page.getByRole("button", { name: "Подключить Google" }).click();
  await expect(page.getByText("Вход через Google включён")).toBeVisible();

  // the same Google account cannot be connected to a second person
  const other = await (await browser.newContext({ locale: "ru-RU" })).newPage();
  await registerWithCompany(other, "Другой", "Чужая");
  await useGoogle(other, mine);
  await other.goto("/settings/security");
  await other.locator("#google-password").fill(PASSWORD);
  await other.getByRole("button", { name: "Подключить Google" }).click();
  await expect(other.getByText("уже подключён к другому человеку")).toBeVisible();

  await signOut(page);
  await google(page).click();
  await expect(hello(page, "Парольный")).toBeVisible();

  await page.goto("/settings/security");
  await password.fill(PASSWORD);
  await page.getByRole("button", { name: "Отключить Google" }).click();
  await expect(page.getByRole("button", { name: "Подключить Google" })).toBeVisible();
  await signOut(page);
  await google(page).click();
  await expect(page.getByText("Аккаунт с этим email уже есть")).toBeVisible();
});

test("a return from Google that this browser did not start opens nothing", async ({ page }) => {
  await register(page, "Жертва");
  const stranger = await page.context().browser()!.newPage();
  const code = Buffer.from(JSON.stringify({ ...account("Подделка"), email_verified: true })).toString("base64url");
  for (const query of [`code=${code}`, `code=${code}&state=made-up`]) {
    await stranger.goto(`/api/auth/callback/google?${query}`);
    await expect(stranger.getByText("Google не подтвердил вход"), query).toBeVisible();
    await stranger.goto("/customers");
    await expect(stranger).toHaveURL(/\/login/);
  }
  // the rest of the library's interface stays unpublished
  const answer = await page.request.get("/api/auth/get-session");
  expect(answer.status()).toBe(404);
});
