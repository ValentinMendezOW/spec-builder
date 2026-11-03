import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("analysis export product scopes", () => {
  it.each([false, true])(
    "supports both document formats when downstream delivery is %s",
    async (enabled) => {
      vi.resetModules();
      vi.stubEnv("NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY", String(enabled));
      const { createDemoProject } = await import("@/fixtures/demo-project");
      const { runDemoAction } = await import("@/lib/workflow/run-demo-action");
      const { generateCanonicalExports } = await import(
        "@/lib/exports/export-bundle"
      );
      let project = createDemoProject();
      for (const kind of ["analysis-docx", "analysis-pdf"]) {
        await expect(
          generateCanonicalExports(project, "2026-11-03T12:00:00.000Z", kind),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
      for (const action of [
        "analyze-readiness",
        "answer-clarification",
        "generate-prd",
        "run-validation",
        "run-review",
        "revise-prd",
        "approve-prd",
      ] as const)
        project = runDemoAction(project, action);
      for (const kind of ["analysis-docx", "analysis-pdf"]) {
        const files = await generateCanonicalExports(
          project,
          "2026-11-03T12:00:00.000Z",
          kind,
        );
        expect(files).toHaveLength(1);
        expect(files[0]!.filename).toMatch(/-analysis-document\.(?:pdf|docx)$/);
      }
    },
  );
});
