import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { getExpectedTwilioSignature } from "twilio/lib/webhooks/webhooks";
import { registerWithCompany } from "./helpers";

const ORIGIN = "http://127.0.0.1:3100";
const CLOSED = "http://127.0.0.1:3101";

/** What Twilio does: a signed form for each step of a call. */
function phoneCall(request: APIRequestContext, to: string, origin = ORIGIN) {
  const base = { CallSid: `CA${randomUUID()}`, To: to, From: "+13235550144" };
  return async (step: string, more: Record<string, string> = {}) => {
    const form = { ...base, ...more };
    const url = `${origin}/api/voice/${step}`;
    const response = await request.post(url, { form, headers: { "X-Twilio-Signature": getExpectedTwilioSignature("test-token", url, form) } });
    expect(response.status()).toBe(200);
    return response.text();
  };
}

async function addNumber(page: Page, mode: "Сначала я, потом оператор" | "Сразу оператор") {
  const digits = `213${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  await page.goto("/settings/phone");
  await page.getByLabel("Номер Twilio").fill(digits);
  await page.getByLabel("Язык оператора").selectOption("Русский");
  await page.getByLabel("Кто отвечает").selectOption(mode);
  await page.getByLabel("Ваш телефон").fill("323-555-0199");
  await page.getByRole("button", { name: "Добавить номер" }).click();
  await expect(page.getByRole("button", { name: "Убрать" })).toBeVisible();
  return `+1${digits}`;
}

test("nobody takes the phone: the operator talks and a lead with a summary appears", async ({ page, request }) => {
  await registerWithCompany(page, "Тест", "Звонки");
  const number = await addNumber(page, "Сначала я, потом оператор");
  const call = phoneCall(request, number);
  expect(await call("incoming")).toContain("<Number>+13235550199</Number>");
  const hello = await call("dialed", { DialCallStatus: "no-answer" });
  expect(hello).toContain("автоматический помощник");
  expect(hello).toContain("записывается текстом");
  expect(hello).toContain("<Gather");
  expect(await call("said", { SpeechResult: "" })).toContain("не расслышал");
  expect(await call("said", { SpeechResult: "Не холодит кондиционер" })).toContain("Какой адрес?");
  const bye = await call("said", { SpeechResult: "500 Test Ave, завтра утром" });
  expect(bye).toContain("мы перезвоним");
  expect(bye).toContain("<Hangup/>");
  await call("ended", { CallStatus: "completed", CallDuration: "75" });

  await page.goto("/leads");
  await expect(page.getByRole("link", { name: /Боб Тестов/ })).toHaveCount(1);
  await page.getByRole("link", { name: "Звонки" }).click();
  await expect(page.getByText("Говорил с оператором")).toBeVisible();
  await expect(page.getByText("1 мин 15 с")).toBeVisible();
  await page.getByText("Текст разговора").click();
  await expect(page.getByText("Какой адрес?")).toBeVisible();
  await page.getByRole("link", { name: "Заявка", exact: true }).click();
  await expect(page.getByText("Когда удобно: завтра утром")).toBeVisible();
  await expect(page.getByText("500 Test Ave")).toBeVisible();
});

test("a transfer to a person, a dropped call, silence of the assistant, an answered call", async ({ page, request }) => {
  await registerWithCompany(page, "Тест", "Звонки 2");
  const number = await addNumber(page, "Сразу оператор");
  const transfer = phoneCall(request, number);
  expect(await transfer("incoming")).toContain("<Gather");
  expect(await transfer("said", { SpeechResult: "Мне нужен человек" })).toContain("<Number>+13235550199</Number>");
  expect(await transfer("dialed", { DialCallStatus: "completed" })).toContain("<Hangup/>");
  await transfer("ended", { CallDuration: "30" });

  const dropped = phoneCall(request, number);
  await dropped("incoming");
  await dropped("said", { SpeechResult: "Не греет" });
  await dropped("ended", { CallDuration: "9" });

  const silent = phoneCall(request, number);
  await silent("incoming");
  expect(await silent("said", { SpeechResult: "молчи" })).toContain("<Number>+13235550199</Number>");
  expect(await silent("dialed", { DialCallStatus: "busy" })).toContain("перезвоним");

  const missed = phoneCall(request, number);
  await missed("incoming");
  await missed("ended", { CallDuration: "2" });

  await page.goto("/calls");
  await expect(page.getByText("Ответили")).toHaveCount(1);
  await expect(page.getByText("Пропущен")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Заявка", exact: true })).toHaveCount(2);
  await page.goto("/leads");
  await expect(page.getByText("молчи")).toBeVisible();
});

test("a stranger cannot pretend to be the telephone company", async ({ request }) => {
  const form = { CallSid: `CA${randomUUID()}`, To: "+12135550100", From: "+13235550144" };
  expect((await request.post("/api/voice/incoming", { form })).status()).toBe(403);
  expect((await request.post("/api/voice/incoming", { form, headers: { "X-Twilio-Signature": "wrong" } })).status()).toBe(403);
  expect((await request.post("/api/voice/other", { form })).status()).toBe(404);
  expect(await phoneCall(request, "+12135550100")("incoming")).toContain("not in service");
});

test("without the assistant the words of the caller become the lead", async ({ page, request }) => {
  await registerWithCompany(page, "Тест", "Звонки 3");
  const number = await addNumber(page, "Сразу оператор");
  const call = phoneCall(request, number, CLOSED);
  expect(await call("incoming")).toContain("Назовите имя, адрес");
  expect(await call("said", { SpeechResult: "Это Боб, течёт кондиционер" })).toContain("<Hangup/>");
  await page.goto("/leads");
  await expect(page.getByText("Это Боб, течёт кондиционер")).toBeVisible();
});
