import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  // The real package refuses to load outside the Next.js server.
  "server-only": path.resolve(import.meta.dirname, "node_modules/server-only/empty.js"),
};

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        resolve: { alias },
        test: {
          name: "db",
          include: ["tests/db/**/*.test.ts"],
          testTimeout: 20_000,
          // Fixed on purpose: these tests never run against a hosted database.
          env: {
            DATABASE_URL: "postgres://crm_app:local@127.0.0.1:54329/crm",
            AUTH_DATABASE_URL: "postgres://crm_auth:local@127.0.0.1:54329/crm",
          },
        },
      },
    ],
  },
});
