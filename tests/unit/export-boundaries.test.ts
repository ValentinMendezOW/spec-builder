import { describe, expect, it, vi } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import { runDemoAction } from "@/lib/workflow";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import { generateCanonicalExports } from "@/lib/exports";
import { getProject } from "@/lib/db/projects";
import { GET as downloadExport } from "@/app/api/projects/[projectId]/exports/[kind]/route";
import { POST as exportManifest } from "@/app/api/projects/[projectId]/exports/route";

vi.mock("@/lib/db/projects", () => ({ getProject: vi.fn() }));

function approvedProject() {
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
  return project;
}

function context(kind = "prd-docx") {
  return { params: Promise.resolve({ projectId: "demo", kind }) };
}

describe("export approval boundaries", () => {
  it("rejects all draft downloads and the manifest even when a canonical draft exists", async () => {
    const draft = createDemoProject();
    vi.mocked(getProject).mockResolvedValue(draft);
    await expect(
      generateCanonicalExports(draft, new Date().toISOString()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const kind of [
      "prd-docx",
      "quality-html",
      "audit-json",
      "run-metrics-csv",
    ]) {
      const response = await downloadExport(
        new Request(`http://localhost/api/projects/demo/exports/${kind}`),
        context(kind),
      );
      expect(response.status).toBe(403);
      expect(response.headers.get("x-correlation-id")).toBeTruthy();
    }
    const manifest = await exportManifest(
      new Request("http://localhost/api/projects/demo/exports", {
        method: "POST",
      }),
      context(),
    );
    expect(manifest.status).toBe(403);
  });

  it("downloads an exact approved version and rejects content changes under the old approval", async () => {
    const approved = approvedProject();
    expect(evaluateCanonicalExportApproval(approved).allowed).toBe(true);
    vi.mocked(getProject).mockResolvedValue(approved);
    const response = await downloadExport(
      new Request("http://localhost/api/projects/demo/exports/prd-docx"),
      context(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("wordprocessingml");
    approved.prd!.sections[0]!.content += " Changed after sign-off.";
    expect(evaluateCanonicalExportApproval(approved)).toMatchObject({
      allowed: false,
      reason: expect.stringContaining("differs from its approved version"),
    });
    expect(
      (
        await downloadExport(
          new Request("http://localhost/api/projects/demo/exports/prd-docx"),
          context(),
        )
      ).status,
    ).toBe(403);
  });

  it("requires the same project, recorded human decision, approved snapshot, and passing QA", () => {
    const approved = approvedProject();
    const wrongProject = structuredClone(approved);
    wrongProject.prd!.approval!.projectId = "other-project";
    expect(evaluateCanonicalExportApproval(wrongProject).allowed).toBe(false);
    const missingDecision = structuredClone(approved);
    missingDecision.approvals = [];
    expect(evaluateCanonicalExportApproval(missingDecision).allowed).toBe(
      false,
    );
    const missingSnapshot = structuredClone(approved);
    missingSnapshot.prdVersions = [];
    expect(evaluateCanonicalExportApproval(missingSnapshot).allowed).toBe(
      false,
    );
    const wrongSnapshot = structuredClone(approved);
    wrongSnapshot.prdVersions.at(-1)!.projectId = "other-project";
    expect(evaluateCanonicalExportApproval(wrongSnapshot).allowed).toBe(false);
    const missingQA = structuredClone(approved);
    missingQA.qualityReport = null;
    expect(evaluateCanonicalExportApproval(missingQA).allowed).toBe(false);
    const failedQA = structuredClone(approved);
    failedQA.qualityReport!.approvalAllowed = false;
    expect(evaluateCanonicalExportApproval(failedQA).allowed).toBe(false);
  });
});
