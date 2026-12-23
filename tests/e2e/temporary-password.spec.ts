import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { useGoogle } from "./google";
import { PASSWORD, newEmail, signIn } from "./helpers";

function createOwner(email: string) {
  const env = { ...process.env, OWNER_EMAIL: email, OWNER_NAME: "Владелец", COMPANY_NAME: "Готовая компания" };
  return execFileSync("node", ["scripts/create-owner.mjs"], { env }).toString().trim();
}

test("the temporary password only lets the owner choose their own", async ({ page, browser }) => {
  const email = newEmail();
  const temporary = createOwner(email);
  const thief = await (await browser.newContext({ locale: "ru-RU" })).newPage();
  await signIn(thief, email, temporary);
  await expect(thief.getByRole("heading", { name: "Придумайте свой пароль" })).toBeVisible();

  await signIn(page, email, temporary);
  const heading = page.getByRole("heading", { name: "Придумайте свой пароль" });
  await expect(heading).toBeVisible();
  for (const path of ["/", "/customers", "/settings/security", "/welcome", "/login"]) {
    await page.goto(path);
    await expect(heading, path).toBeVisible();
  }
  const save = async (password: string, again = password) => {
    await page.getByLabel("Пароль", { exact: true }).fill(password);
    await page.getByLabel("Пароль ещё раз").fill(again);
    await page.getByRole("button", { name: "Сохранить пароль" }).click();
  };
  await save(PASSWORD, "Another-password-1");
  await expect(page.getByText("Пароли не совпали")).toBeVisible();
  await save(temporary);
  await expect(page.getByText("Это временный пароль")).toBeVisible();
  await save(PASSWORD);
  await expect(page.getByRole("heading", { name: "Здравствуйте, Владелец" })).toBeVisible();
  await page.goto("/settings/company");
  await expect(page.getByLabel("Название", { exact: true })).toHaveValue("Готовая компания");
  await page.goto("/new-password");
  await expect(page.getByRole("heading", { name: "Здравствуйте, Владелец" })).toBeVisible();

  // the other one is out, and the temporary password is dead
  await thief.goto("/");
  await expect(thief.getByRole("heading", { name: "Вход", exact: true })).toBeVisible();
  await signIn(thief, email, temporary);
  await expect(thief.getByText("Неверный email или пароль")).toBeVisible();

  // Google with the same email opens the same account
  await useGoogle(thief, { sub: randomUUID(), email, name: "Владелец" });
  await thief.goto("/login");
  await thief.getByRole("button", { name: "Продолжить с Google" }).click();
  await expect(thief.getByRole("heading", { name: "Здравствуйте, Владелец" })).toBeVisible();

  // a lost phone is signed out from another device
  await page.goto("/settings/security");
  await page.getByRole("button", { name: "Выйти на всех устройствах" }).click();
  await expect(page.getByRole("heading", { name: "Вход", exact: true })).toBeVisible();
  await thief.goto("/");
  await expect(thief.getByRole("heading", { name: "Вход", exact: true })).toBeVisible();
});

test("an expired temporary password does not work", async ({ page }) => {
  const email = newEmail();
  const temporary = createOwner(email);
  const client = new pg.Client("postgres://postgres:local@127.0.0.1:54329/crm");
  await client.connect();
  await client.query(`update auth.users set "temporaryPasswordUntil" = now() - interval '1 minute' where email = $1`, [email]);
  await client.end();
  await signIn(page, email, temporary);
  await expect(page.getByText("Срок временного пароля истёк")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Вход", exact: true })).toBeVisible();
});
