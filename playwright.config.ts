import { defineConfig, devices } from "@playwright/test";

const port = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: 3,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${port}`, locale: "ru-RU", trace: "retain-on-failure" },
  projects: [
    // 390 px wide, touch: the phone is the main screen of this product
    { name: "phone", use: { ...devices["iPhone 14"], defaultBrowserType: "chromium", browserName: "chromium" }, testIgnore: /desktop/ },
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testMatch: /desktop/ },
  ],
  webServer: {
    command: `npm run build && npm run start -- --port ${port} --hostname 127.0.0.1`,
    url: `http://127.0.0.1:${port}/login`,
    env: { APP_URL: `http://127.0.0.1:${port}` },
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
