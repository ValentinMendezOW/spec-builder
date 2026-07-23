import { defineConfig, devices } from "@playwright/test";

const e2eBaseUrl = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "./artifacts/test-results",
  fullyParallel: false,
  reporter: "list",
  expect: { timeout: 20_000 },
  use: {
    baseURL: e2eBaseUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "corepack pnpm dev --hostname 127.0.0.1 --port 3100",
    url: e2eBaseUrl,
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      ...process.env,
      DEMO_MODE: "true",
      NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY: "false",
      OPENAI_API_KEY: "",
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
