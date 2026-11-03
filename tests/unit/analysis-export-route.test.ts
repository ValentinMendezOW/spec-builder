import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { getProject } from "@/lib/db/projects";
import { GET } from "@/app/api/projects/[projectId]/exports/[kind]/route";

vi.mock("@/lib/db/projects", () => ({ getProject: vi.fn() }));
afterEach(() => {
  vi.clearAllMocks();
});

describe("analysis downloads", () => {
  it.each(["analysis-docx", "analysis-pdf"])(
    "serves %s with safe names, real bytes and the requested correlation ID",
    async (kind) => {
      let project = createDemoProject();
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
      project.metadata.name = '../../ CrÉdito "\r\n / México';
      vi.mocked(getProject).mockResolvedValue(project);
      const request = new Request(
        `http://localhost/api/projects/demo/exports/${kind}`,
        { headers: { "x-correlation-id": "analysis-export-20261103" } },
      );
      const response = await GET(request, {
        params: Promise.resolve({ projectId: "demo", kind }),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("x-correlation-id")).toBe(
        "analysis-export-20261103",
      );
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("content-disposition")).toBe(
        `attachment; filename="credito-mexico-analysis-document.${kind === "analysis-pdf" ? "pdf" : "docx"}"`,
      );
      expect(response.headers.get("content-type")).toBe(
        kind === "analysis-pdf"
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
      const buffer = Buffer.from(await response.arrayBuffer());
      expect(
        buffer.subarray(0, kind === "analysis-pdf" ? 5 : 2).toString(),
      ).toBe(kind === "analysis-pdf" ? "%PDF-" : "PK");
      project.approvals = [];
      const denied = await GET(request, {
        params: Promise.resolve({ projectId: "demo", kind }),
      });
      expect(denied.status).toBe(403);
      expect(denied.headers.get("x-correlation-id")).toBe(
        "analysis-export-20261103",
      );
    },
  );
});
