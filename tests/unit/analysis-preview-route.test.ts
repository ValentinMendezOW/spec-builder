import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { getProject } from "@/lib/db/projects";
import { composeAnalysisDocument } from "@/lib/exports/analysis-document";
import { GET } from "@/app/api/projects/[projectId]/analysis-preview/route";

vi.mock("@/lib/db/projects", () => ({ getProject: vi.fn() }));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("read-only analysis preview", () => {
  it.each([true, false])(
    "uses stored provenance when runtime mode differs from stored demo=%s",
    async (storedDemo) => {
      const project = createDemoProject();
      project.metadata.demoMode = storedDemo;
      vi.stubEnv("DEMO_MODE", String(!storedDemo));
      const before = structuredClone(project);
      vi.mocked(getProject).mockResolvedValue(project);
      const response = await GET(
        new Request("http://localhost/api/projects/demo/analysis-preview", {
          headers: { "x-correlation-id": "analysis-preview-test" },
        }),
        { params: Promise.resolve({ projectId: "demo" }) },
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("x-correlation-id")).toBe(
        "analysis-preview-test",
      );
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect((await response.json()).data).toEqual(
        composeAnalysisDocument(before),
      );
      expect(project).toEqual(before);
      expect(getProject).toHaveBeenCalledExactlyOnceWith("demo");
    },
  );
  it("reports a missing draft without generating one", async () => {
    const project = createDemoStarterProject();
    const before = structuredClone(project);
    vi.mocked(getProject).mockResolvedValue(project);
    const response = await GET(
      new Request("http://localhost/api/projects/demo/analysis-preview"),
      { params: Promise.resolve({ projectId: "demo" }) },
    );
    expect(response.status).toBe(409);
    expect(project).toEqual(before);
  });
});
