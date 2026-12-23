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

  // the form itself comes first, the assistant only when it is called
  const words = page.getByLabel("Расскажите простыми словами");
  await expect(words).toHaveCount(0);
  await page.getByRole("button", { name: /^Волшебный помощник/ }).click();
  await words.fill("молчи");
  await page.getByRole("button", { name: "Предложить", exact: true }).click();
  await expect(page.getByText("Помощник сейчас не ответил.")).toBeVisible();

  await words.fill("поменял мотор вентилятора, 4 соединителя, проверил");
  await page.getByRole("button", { name: "Предложить", exact: true }).click();
  const draft = page.getByRole("region", { name: "Предложение, проверьте" });
  await expect(draft).toContainText("Condenser fan motor replacement");
  await expect(draft).toContainText("Перевод: Заменили мотор вентилятора конденсатора и проверили работу.");
  await expect(draft).toContainText("Есть в прайсе, $180.00");
  await expect(draft).toContainText("Вы этого не говорили, проверьте: XR14");
  await expect(draft).toContainText("Модель мотора");
  // nothing is in the form yet
  const services = page.getByRole("group", { name: "Работы", exact: true });
  const materials = page.getByRole("group", { name: "Материалы", exact: true });
  await expect(services.getByRole("listitem")).toHaveCount(0);
  await draft.getByRole("button", { name: "Добавить в документ" }).click();
  await expect(services.getByRole("listitem")).toContainText("$180.00");
  await expect(materials.getByRole("listitem")).toHaveCount(2);
  await expect(materials.getByRole("listitem").first()).toContainText("нет цены");
  await expect(materials.getByRole("listitem").last().getByRole("button")).toContainText("4");

  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Condenser fan motor replacement" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Что сделано, для клиента" }).or(page.getByText("Replaced the condenser fan motor and tested the unit."))).toBeVisible();

  // the other test server has no key: everything works, and the assistant says what it needs
  await page.goto("http://127.0.0.1:3101/jobs/new");
  await expect(services.getByRole("button", { name: "Добавить работу" })).toBeVisible();
  await page.getByRole("button", { name: /^Волшебный помощник/ }).click();
  await expect(page.getByText(/Помощник пока не подключён/)).toBeVisible();
  await expect(words).toHaveCount(0);
});

test("a photo of a part fills only its block, and what was read stands next to the photo", async ({ page }) => {
  await registerWithCompany(page, "Тест", "Фото");
  await page.goto("/estimates/new");
  await page.getByLabel("Название документа").fill("My title");
  await page.getByRole("button", { name: "Помощник: Материалы" }).click();
  const helper = page.getByRole("region", { name: "Помощник: Материалы" });
  // a phone opens its camera at once
  await expect(helper.getByRole("button", { name: "Сфотографировать" })).toBeVisible();
  await expect(helper.getByLabel("Сфотографировать").and(page.locator("input"))).toHaveAttribute("capture", "environment");
  const picture = { name: "part.png", mimeType: "image/png", buffer: await page.screenshot() };
  await helper.locator("input[type=file]").last().setInputFiles([picture]);
  await expect(helper.getByRole("img", { name: "Фото 1" })).toBeVisible();
  await helper.locator("input[type=file]").last().setInputFiles([{ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("no picture") }]);
  await expect(helper.getByText(/Это фото не открылось/)).toBeVisible();
  await helper.getByRole("button", { name: "Предложить", exact: true }).click();
  const offer = helper.getByRole("region", { name: "Предложение, проверьте" });
  await expect(offer).toContainText("45/5 MFD 440 VAC");
  await expect(offer).toContainText("Часть надписи не видно");
  await expect(offer).toContainText("это предположение");
  await expect(offer).toContainText("Какого он производителя?");
  await expect(offer).toContainText("проверьте: ZX900");
  await expect(offer).toContainText("Нет в прайсе");
  await expect(offer).not.toContainText("Replace capacitor");
  await expect(offer).not.toContainText("Not for a block");
  await offer.getByRole("button", { name: "Добавить в документ" }).click();
  await expect(helper).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Материалы", exact: true }).getByRole("listitem")).toContainText("Dual run capacitor 45/5 MFD 440 VAC");
  await expect(page.getByRole("group", { name: "Работы", exact: true }).getByRole("listitem")).toHaveCount(0);
  await expect(page.getByLabel("Название документа")).toHaveValue("My title");
});

test("spoken words go into the field next to typed ones, and a description is improved on request", async ({ page }) => {
  await page.addInitScript(() => {
    class Fake {
      lang = ""; onresult?: (e: object) => void; onend?: () => void; onerror?: (e: object) => void;
      start() { (window as unknown as { voice: Fake }).voice = this; }
      stop() { this.onend?.(); }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
  });
  type Voice = { voice: { lang: string; onresult: (e: object) => void; onerror: (e: object) => void; onend: () => void } };
  const say = (resultIndex: number, ...phrases: string[]) =>
    page.evaluate(([i, list]) => (window as unknown as Voice).voice.onresult({ resultIndex: i, results: (list as string[]).map((transcript) => ({ isFinal: true, 0: { transcript } })) }), [resultIndex, phrases] as const);
  await registerWithCompany(page, "Тест", "Голос");
  await page.goto("/estimates/new");
  await page.getByRole("button", { name: /^Волшебный помощник/ }).click();
  const helper = page.getByRole("region", { name: "Волшебный помощник" });
  const words = helper.getByLabel("Расскажите простыми словами");
  await words.fill("Срочно.");
  await helper.getByRole("button", { name: "Говорить" }).click();
  await expect(helper.getByText(/^Слушаю/)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Voice).voice.lang)).toBe("ru-RU");
  await say(0, "поменял");
  await say(0, "поменял мотор");
  await expect(words).toHaveValue("Срочно. поменял мотор");
  // corrected by hand while it listens: the correction stays
  await words.fill("Поменял мотор вентилятора");
  await say(1, "поменял мотор", "проверил запуск");
  await expect(words).toHaveValue("Поменял мотор вентилятора проверил запуск");
  await helper.getByRole("button", { name: "Готово" }).click();
  await expect(helper.getByText(/^Слушаю/)).toHaveCount(0);
  await helper.getByRole("button", { name: "Говорить" }).click();
  await page.evaluate(() => { const { voice } = window as unknown as Voice; voice.onerror({ error: "not-allowed" }); voice.onend(); });
  await expect(helper.getByRole("alert")).toContainText("Браузер не пускает к микрофону");
  await helper.getByRole("button", { name: "Закрыть помощника" }).click();

  const services = page.getByRole("group", { name: "Работы", exact: true });
  await services.getByRole("button", { name: "Добавить работу" }).click();
  await services.getByRole("combobox", { name: /Найти или вписать/ }).fill("Fan motor");
  await page.getByRole("option", { name: "Добавить «Fan motor»" }).click();
  const description = services.getByLabel("Описание");
  await description.fill("motor replace");
  await services.getByRole("button", { name: "Помощник: написать текст" }).click();
  await services.getByRole("button", { name: "Предложить", exact: true }).click();
  await expect(services.getByText("Проверили запуск.")).toBeVisible();
  await expect(description).toHaveValue("motor replace");
  await services.getByRole("button", { name: "Поставить это описание" }).click();
  await expect(description).toHaveValue("Replaced the fan motor.\nTested the start.");
});
