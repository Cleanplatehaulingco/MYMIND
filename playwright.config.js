"use strict";

/**
 * Playwright configuration for the Carrier Navigator end-to-end test.
 *
 * Chromium is expected to be preinstalled (PLAYWRIGHT_BROWSERS_PATH). The
 * server is started by Playwright against a throwaway data file so the test
 * never touches a developer's or a deployment's real store.
 */

const { defineConfig, devices } = require("@playwright/test");

const PORT = process.env.E2E_PORT || 5310;

module.exports = defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? "list" : [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    // Use a preinstalled Chromium when the environment provides one whose build
    // number differs from the @playwright/test package's expected download.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : undefined
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node server/index.js`,
    url: `http://127.0.0.1:${PORT}/api/healthz`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      PORT: String(PORT),
      // Isolated store so the e2e run cannot mutate development data.
      DATA_PATH: "data/e2e-store.json",
      NODE_ENV: "test",
      APP_ENV: "test"
    }
  }
});
