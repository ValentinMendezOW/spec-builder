import { describe, expect, it } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import { generateCanonicalExports } from "@/lib/exports";
import { MockJiraAdapter } from "@/lib/jira";
import { CanonicalProjectSchema } from "@/lib/schemas";
import { runDemoAction } from "@/lib/workflow";

describe("deterministic demo domain integration", () => {
  it("exports the active BRD scope while preserving the dormant Jira dry run", async () => {
    let project = createDemoProject();
    project = runDemoAction(project, "analyze-readiness");
    expect(project.readiness?.contradictions.join(" ")).toMatch(
      /reuse-window trigger.*deletion timing/i,
    );
    expect(project.readiness?.missingNonFunctionalAreas).toEqual([]);
    project = runDemoAction(project, "answer-clarification", {
      disposition: "Answered",
      response:
        "Start the 30-day reuse window at the last verified upload and retain the decision for accountable-owner confirmation.",
    });
    project = runDemoAction(project, "generate-prd");
    project = runDemoAction(project, "run-validation");
    project = runDemoAction(project, "run-review");
    project = runDemoAction(project, "revise-prd");
    project = runDemoAction(project, "approve-prd", {
      approvalRationale: "Explicit POC approval.",
    });
    expect(CanonicalProjectSchema.safeParse(project).success).toBe(true);

    const exports = await generateCanonicalExports(
      project,
      "2026-01-15T17:00:00.000Z",
    );
    expect(exports.map((artifact) => artifact.filename)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/-brd\.md$/),
        expect.stringMatching(/-brd\.docx$/),
        expect.stringMatching(/-technical-requirements-annex\.md$/),
        expect.stringMatching(/-traceability\.csv$/),
        expect.stringMatching(/-audit-history\.json$/),
      ]),
    );
    expect(exports.some((artifact) => artifact.filename.includes("jira"))).toBe(
      false,
    );
    const annex = exports.find((artifact) =>
      artifact.filename.endsWith("-technical-requirements-annex.md"),
    );
    expect(annex?.mimeType).toBe("text/markdown; charset=utf-8");
    expect(annex?.content).toEqual(expect.stringContaining("REQ-INT-001"));

    const dryRun = await new MockJiraAdapter(false).dryRun(
      project.jiraWorkItems,
      "DEMO",
    );
    expect(dryRun.valid).toBe(true);
    expect(dryRun.writeEnabled).toBe(false);
    expect(dryRun.payloads[0]?.payload.fields.description.type).toBe("doc");
  });
});
