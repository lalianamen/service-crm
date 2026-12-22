import { createHmac, randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";

export const PASSWORD = "Test-password-1";
export const newEmail = () => `${randomUUID()}@example.com`;

export async function register(page: Page, name: string, email = newEmail()) {
  await page.goto("/signup");
  await fillSignup(page, name, email);
  return email;
}

export async function fillSignup(page: Page, name: string, email: string) {
  await page.getByLabel("Ваше имя").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(PASSWORD);
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
}

export async function registerWithCompany(page: Page, name: string, company: string) {
  const email = await register(page, name);
  await expect(page.getByRole("heading", { name: "Создайте компанию" })).toBeVisible();
  await page.getByLabel("Название компании").fill(company);
  await page.getByRole("button", { name: "Создать компанию" }).click();
  await expect(page.getByRole("heading", { name: `Здравствуйте, ${name}` })).toBeVisible();
  return email;
}

export async function addCustomer(page: Page, data: { name?: string; phone?: string; street?: string }) {
  await page.goto("/customers/new");
  if (data.name) await page.getByLabel("Имя", { exact: true }).fill(data.name);
  if (data.phone) await page.getByLabel("Телефон", { exact: true }).fill(data.phone);
  if (data.street) await page.getByLabel("Улица и дом").fill(data.street);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
}

/** The owner makes a link, another person opens it on their own phone, registers and joins. */
export async function joinByLink(browser: Browser, owner: Page, role: "Администратор" | "Сотрудник", name: string) {
  await owner.goto("/settings/team");
  await owner.getByRole("radio", { name: new RegExp(role) }).check();
  await owner.getByRole("button", { name: "Создать ссылку" }).click();
  const link = await owner.getByRole("textbox", { name: /Ссылка готова/ }).inputValue();

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ru-RU" });
  const page = await context.newPage();
  await page.goto(link);
  await page.getByRole("link", { name: "Создать аккаунт" }).click();
  await fillSignup(page, name, newEmail());
  await page.getByRole("button", { name: "Присоединиться" }).click();
  await expect(page.getByRole("heading", { name: `Здравствуйте, ${name}` })).toBeVisible();
  return { page, link };
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти" }).click();
}

/** What an authenticator app shows for this key right now (RFC 6238). */
export function totp(secret: string) {
  const bits = [...secret.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[19] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
