import { pathToFileURL } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const port = 3100;
// The same build with registration closed and without the assistant, the way the real site runs.
const closedPort = 3101;
export const SETUP_TOKEN = "test-setup-token";
const env = (p: number) => ({
  APP_URL: `http://127.0.0.1:${p}`,
  DATABASE_URL: "postgres://crm_app:local@127.0.0.1:54329/crm",
  AUTH_DATABASE_URL: "postgres://crm_auth:local@127.0.0.1:54329/crm",
  AUTH_SECRET: "test-secret-only-for-the-local-database",
  SMTP_URL: "smtp://127.0.0.1:54331",
  MAIL_FROM: "Service CRM <no-reply@example.com>",
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  FILES_URL: "http://127.0.0.1:54332/crm-files",
  FILES_KEY_ID: "local",
  FILES_SECRET: "local",
  FILES_REGION: "us-east-2",
  GEOAPIFY_API_KEY: "test-key",
  TWILIO_AUTH_TOKEN: "test-token",
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${pathToFileURL("tests/e2e/fake-services.mjs")}`,
});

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
  webServer: [
    { command: "npm run files", url: "http://127.0.0.1:54332/", reuseExistingServer: !process.env.CI },
    {
      command: `npm run build && npm run start -- --port ${port} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${port}/login`,
      env: { ...env(port), SIGNUP: "open", ANTHROPIC_API_KEY: "test-key" },
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      // waits for the build of the first one
      command: `node -e "(async()=>{for(;;){try{await fetch('http://127.0.0.1:${port}/login');break}catch{await new Promise(r=>setTimeout(r,500))}}})()" && npm run start -- --port ${closedPort} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${closedPort}/login`,
      env: { ...env(closedPort), SIGNUP: "closed", SETUP_TOKEN },
      timeout: 200_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
