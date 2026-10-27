import { defineConfig, devices } from "@playwright/test";

const externalBase = process.env.PLAYWRIGHT_BASE_URL;
const e2eBaseUrl = externalBase || "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "./artifacts/test-results",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  expect: { timeout: 20_000 },
  use: {
    baseURL: e2eBaseUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Synthetic UI marker only. Server/API roles and approval gates are unchanged.
    storageState: {
      cookies: [
        {
          name: "bbva-demo-access",
          value: "preview",
          domain: new URL(e2eBaseUrl).hostname,
          path: "/",
          httpOnly: false,
          secure: new URL(e2eBaseUrl).protocol === "https:",
          sameSite: "Lax",
          expires: -1,
        },
      ],
      origins: [],
    },
  },
  // Build first; this server initializes only its disposable demo database.
  webServer: externalBase
    ? undefined
    : {
        command:
          "corepack pnpm db:migrate && corepack pnpm db:seed && corepack pnpm start --hostname 127.0.0.1 --port 3100",
        url: `${e2eBaseUrl}/api/health`,
        reuseExistingServer: false,
        timeout: 120000,
        env: {
          ...process.env,
          DEMO_MODE: "true",
          DATABASE_URL: process.env.E2E_DATABASE_URL || "file:./e2e.db",
          JIRA_WRITE_ENABLED: "false",
          NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY: "false",
          OPENAI_API_KEY: "",
        },
      },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
