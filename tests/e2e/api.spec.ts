import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { addCustomer, registerWithCompany } from "./helpers";

async function makeKey(page: Page, access: "Только смотреть" | "Смотреть и добавлять") {
  await page.goto("/settings/api");
  await page.getByLabel("Название").fill("Сайт");
  await page.getByRole("radio", { name: access }).check();
  await page.getByRole("button", { name: "Создать ключ" }).click();
  return page.getByRole("textbox", { name: "Ключ", exact: true }).inputValue();
}

test("a website sends a lead, it becomes a job; a revoked key is dead", async ({ page, request }) => {
  await registerWithCompany(page, "Тест", "Заявки");
  const key = await makeKey(page, "Смотреть и добавлять");
  const headers = { Authorization: `Bearer ${key}`, "Idempotency-Key": randomUUID() };
  const lead = { name: "Боб Тестов", phone: "323-555-0123", address: "500 Test Ave", note: "Не холодит кондиционер", source: "Сайт" };
  const first = await request.post("/api/v1/leads", { headers, data: lead });
  expect(first.status()).toBe(201);
  const again = await request.post("/api/v1/leads", { headers, data: lead });
  expect(await again.json()).toEqual(await first.json());

  expect((await request.get("/api/v1/leads")).status()).toBe(401);
  expect((await request.get("/api/v1/leads", { headers: { Authorization: "Bearer crm_wrong" } })).status()).toBe(401);
  expect((await request.post("/api/v1/leads", { headers, data: {} })).status()).toBe(422);
  expect((await request.post("/api/v1/leads", { headers, data: { ...lead, company_id: randomUUID() } })).status()).toBe(400);
  expect((await request.get("/api/v1/nothing", { headers })).status()).toBe(404);
  expect((await request.get(`/api/v1/jobs/${randomUUID()}`, { headers })).status()).toBe(404);

  await page.goto("/");
  await page.getByRole("link", { name: /Новые заявки/ }).click();
  await page.waitForURL("**/leads");
  await page.getByRole("link", { name: /Боб Тестов/ }).click();
  await expect(page.getByText("Не холодит кондиционер")).toBeVisible();
  await page.getByRole("link", { name: "Создать работу" }).click();
  await expect(page.getByLabel("Улица и дом")).toHaveValue("500 Test Ave");
  await expect(page.getByLabel("Имя или компания").or(page.locator("#new_customer-name"))).toHaveValue("Боб Тестов");
  await page.getByRole("group", { name: "Работы", exact: true }).getByRole("combobox").fill("Diagnostic");
  await page.getByRole("option", { name: "Добавить «Diagnostic»" }).click();
  await page.getByLabel("Цена, $").fill("89");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Diagnostic" })).toBeVisible();

  const jobs = await (await request.get("/api/v1/jobs?tab=open", { headers })).json();
  expect(jobs).toMatchObject({ total: 1, records: [{ title: "Diagnostic", customer: "Боб Тестов", total_cents: 8900 }] });
  const job = await (await request.get(`/api/v1/jobs/${jobs.records[0].id}`, { headers })).json();
  expect(job.items).toMatchObject([{ kind: "service", name: "Diagnostic", price_cents: 8900 }]);
  expect(JSON.stringify(job)).not.toMatch(/cost|supplier|profit/);
  expect(await (await request.get("/api/v1/leads?tab=converted", { headers })).json()).toMatchObject({ total: 1, records: [{ job_id: job.id }] });
  const made = await request.post("/api/v1/jobs", { headers: { Authorization: headers.Authorization }, data: { customer_id: job.customer.id, title: "By API", items: [{ kind: "material", name: "Filter", quantity: 2, price_cents: 1250 }] } });
  expect(made.status()).toBe(201);
  await page.goto(`/jobs/${(await made.json()).id}`);
  await expect(page.getByText("$25.00").first()).toBeVisible();
  await expect(page.getByText(/^Сайт,/).first()).toBeVisible();

  await page.goto("/settings/api");
  await page.getByRole("button", { name: "Отключить" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Отключить" }).click();
  await expect(page.getByText("Последний раз")).toHaveCount(0);
  expect((await request.get("/api/v1/leads", { headers })).status()).toBe(401);
});

test("an assistant with a reading key sees only the reading tools", async ({ page, request }) => {
  await registerWithCompany(page, "Тест", "Инструменты");
  await addCustomer(page, { name: "Анна", phone: "3235550100" });
  const Authorization = `Bearer ${await makeKey(page, "Только смотреть")}`;
  expect((await request.post("/api/v1/leads", { headers: { Authorization }, data: { name: "X" } })).status()).toBe(403);
  const call = async (method: string, params: object = {}) => {
    const response = await request.post("/api/mcp", {
      headers: { Authorization, Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18" },
      data: { jsonrpc: "2.0", id: 1, method, params },
    });
    const text = await response.text();
    return JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data: {"))!.slice(6)).result;
  };
  expect((await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })).serverInfo.name).toBe("service-crm");
  const names = (await call("tools/list")).tools.map((x: { name: string }) => x.name);
  expect(names).toContain("find_customers");
  expect(names).not.toContain("create_lead");
  const found = await call("tools/call", { name: "find_customers", arguments: { q: "Анна" } });
  expect(JSON.parse(found.content[0].text)).toMatchObject({ total: 1, records: [{ display_name: "Анна" }] });
  expect((await request.post("/api/mcp", { data: {} })).status()).toBe(401);
});

test("another program is told about a new lead, and can check the signature", async ({ page }) => {
  const got: { body: string; signature: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (x) => (body += x));
    req.on("end", () => {
      got.push({ body, signature: String(req.headers["x-crm-signature"]) });
      res.end("ok");
    });
  }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  await registerWithCompany(page, "Тест", "Уведомления");
  await page.goto("/settings/api");
  await page.getByLabel("Адрес программы").fill("https://localhost/");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByText("Нужен адрес, который начинается с https://")).toBeVisible();
  await page.getByLabel("Адрес программы").fill(`https://hook-${(server.address() as AddressInfo).port}.example.com/crm`);
  await page.getByRole("checkbox", { name: "Новая заявка" }).check();
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await page.getByText("Секрет для проверки подписи").click();
  const secret = await page.getByRole("textbox", { name: "Секрет для проверки подписи" }).inputValue();

  await page.goto("/leads/new");
  await page.getByRole("textbox", { name: "Телефон" }).fill("3235550144");
  await page.getByLabel("Что нужно").fill("Чистка");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "(323) 555-0144" })).toBeVisible();
  await expect.poll(() => got.length).toBe(1);
  const [, time, signature] = got[0].signature.match(/^t=(\d+),v1=(\w+)$/)!;
  expect(createHmac("sha256", secret).update(`${time}.${got[0].body}`).digest("hex")).toBe(signature);
  expect(JSON.parse(got[0].body)).toMatchObject({ type: "lead.created", record: { type: "lead" } });
  expect(got[0].body).not.toContain("0144");
  server.close();
});
