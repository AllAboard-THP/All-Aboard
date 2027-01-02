import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

const webUrl = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";
const repoRoot = path.resolve(__dirname, "../..");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  // `next dev` (local runs; the CI serves a production build) compiles a route the first
  // time it is called: this can take over 5 s, Playwright's default, for a page or an
  // answer that works. A check still ends as soon as it is true, so this costs time only
  // when a test fails.
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    baseURL: webUrl,
    trace: "on-first-retry",
    // Default FR: next-intl negotiates from Accept-Language; Playwright Chromium defaults to en-US.
    locale: "fr-FR",
    extraHTTPHeaders: {
      "Accept-Language": "fr-FR,fr;q=0.9",
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.PLAYWRIGHT_SKIP_WEBSERVER
    ? undefined
    : {
        command: "bash scripts/e2e-serve.sh",
        cwd: repoRoot,
        url: webUrl,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
