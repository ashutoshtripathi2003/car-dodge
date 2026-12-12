import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests. Run against a local stack (`npm run stack:start`,
 * `npm run dev`) or any non-production deployment:
 *
 *   E2E_BASE_URL=http://localhost:3000 \
 *   E2E_ADMIN_EMAIL=owner@kpl.local E2E_ADMIN_PASSWORD=... \
 *   npm run test:e2e
 *
 * Admin and auction specs are skipped when admin credentials are not set.
 * The auction spec creates teams, players and an auction: never point it at
 * production.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
    viewport: { width: 1440, height: 900 },
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
});
