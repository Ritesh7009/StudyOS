import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 8000 },
  use: {
    baseURL: "http://127.0.0.1:4192",
    serviceWorkers: "block",
    actionTimeout: 8000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "sh tests/run-server.sh",
    url: "http://127.0.0.1:4192/health/live",
    reuseExistingServer: false,
  },
});
