import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 50000,
  expect: { timeout: 6000 },
  reporter: "list",
  use: {
    actionTimeout: 5000,
    baseURL: "http://localhost:5174",
    ...(process.env.CI ? {} : { channel: "chrome" }),
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command:
        "cd ../backend && .venv/bin/uvicorn tests.browser:app --port 8000",
      env: {
        FRONTEND_URL: "http://localhost:5174",
        DATABASE_URL:
          process.env.TEST_DATABASE_URL ||
          "postgresql+asyncpg:///studyos_test?host=/tmp/studyos-pg&port=55439",
      },
      url: "http://127.0.0.1:8000/health/ready",
    },
    {
      command: "npm run dev -- --port 5174 --strictPort",
      url: "http://localhost:5174",
    },
  ],
});
