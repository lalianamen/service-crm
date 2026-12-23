import { expect, type Page } from "@playwright/test";
import { addCustomer, registerWithCompany } from "./helpers";

/** Opens every inner page by its direct address and checks that "Back" stands in one place and leads one level up. */
export async function walkBack(page: Page) {
  await registerWithCompany(page, "Тест", "Кнопка назад");
  await addCustomer(page, { name: "Анна Примерова", phone: "3235550100" });
  await expect(page.getByRole("heading", { level: 1, name: "Анна Примерова" })).toBeVisible();
  const customer = new URL(page.url()).pathname;
  const id = customer.split("/")[2];
  const make = async (section: string, heading: RegExp) => {
    await page.goto(`/${section}/new?customer=${id}`);
    await page.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    return new URL(page.url()).pathname;
  };
  const job = await make("jobs", /Работа №/);
  const estimate = await make("estimates", /Смета №/);

  const expected: Record<string, string> = {
    "/calls": "/leads", "/search?q=a": "/", "/leads": "/", "/reports": "/", "/settings": "/",
    [customer]: "/customers", [`${customer}/edit`]: customer, [`${customer}/merge`]: customer, "/customers/new": "/customers",
    [job]: "/jobs", [`${job}/edit`]: job, [`${job}/pick-list`]: job, "/jobs/new": "/jobs", [`/jobs/new?customer=${id}`]: customer,
    [estimate]: "/estimates", [`${estimate}/edit`]: estimate, "/estimates/new": "/estimates", "/leads/new": "/leads",
    "/price-book/new?kind=material": "/price-book?kind=material",
    "/settings/company": "/settings", [`/customers/${crypto.randomUUID()}`]: "/customers",
  };
  for (const name of ["categories", "change", "import", "suppliers", "templates"]) expected[`/price-book/${name}`] = "/price-book";
  for (const name of ["api", "backup", "companies", "import", "licenses", "phone", "security", "team"]) expected[`/settings/${name}`] = "/settings";

  const back = page.getByRole("banner").getByRole("link", { name: "Назад", exact: true });
  let place: string | undefined;
  for (const [address, parent] of Object.entries(expected)) {
    await page.goto(address);
    await expect(back, address).toHaveAttribute("href", parent);
    const box = (await back.boundingBox())!;
    expect(box.height, address).toBeGreaterThanOrEqual(44);
    const here = `${Math.round(box.x)}:${Math.round(box.y)}`;
    place ??= here;
    expect(here, address).toBe(place);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), address).toBe(true);
  }
  // it stays in sight at the end of a long form
  await page.goto("/settings/company");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(back).toBeInViewport();
  await back.click();
  await expect(page).toHaveURL("/settings");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(back).toHaveCount(0);
  return { customer, job };
}
