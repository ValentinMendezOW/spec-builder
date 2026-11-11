import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  test: {
    environment: "node",
    // Integration files deliberately exercise the same SQLite demo workspace.
    // Serialize files so another suite cannot reset it during an assertion.
    fileParallelism: false,
    setupFiles: ["tests/setup-env.ts"],
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["lib/{workflow,validation,jira,exports,schemas}/**/*.ts"],
      thresholds: { lines: 80, functions: 80, statements: 80, branches: 70 },
    },
  },
});
