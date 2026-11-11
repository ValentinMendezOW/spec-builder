import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import type { CanonicalProject, WorkflowState } from "@/lib/schemas";
import { projectWorkspace } from "@/lib/ux/workspace";
import { runDemoAction } from "@/lib/workflow";
import {
  addIntakeBlockers,
  recordIntakeDraftOverride,
} from "@/lib/workflow/intake-blockers";
import {
  nextWorkflowAction,
  nextWorkflowActionLabel,
} from "@/lib/workflow/next-action";
import { startNewVersion } from "@/lib/workflow/start-new-version";

function actionFor(project: CanonicalProject) {
  return nextWorkflowAction(project, projectWorkspace(project));
}

function readyProject() {
  let project = runDemoAction(createDemoStarterProject(), "analyze-readiness");
  for (const question of [...project.clarificationQuestions].filter(
    (entry) => entry.status === "Open",
  ))
    project = runDemoAction(project, "answer-clarification", {
      questionId: question.questionId,
      disposition: "Answered",
      response:
        "The accountable owner confirms this fixture decision and its evidence.",
    });
  return project;
}

function reviewedProject() {
  let project = runDemoAction(readyProject(), "generate-prd");
  project = runDemoAction(project, "run-validation");
  return runDemoAction(project, "run-review");
}

describe("one next action from the saved workflow", () => {
  it("asks for actual source material and then offers the existing discovery action", () => {
    const project = createDemoStarterProject();
    expect(actionFor(project)).toMatchObject({
      kind: "execute",
      action: "analyze-readiness",
      view: "readiness",
    });
    project.sources = [];
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "add-sources",
      view: "sources",
    });
  });

  it("navigates to pending human discovery without answering or approving anything", () => {
    const project = runDemoAction(
      createDemoStarterProject(),
      "analyze-readiness",
    );
    const before = JSON.stringify(project);
    const action = actionFor(project);
    expect(action.kind).toBe("navigate");
    expect(["resolve-conflict", "answer-questions"]).toContain(action.id);
    expect(action.target?.kind).toBe("question");
    expect(JSON.stringify(project)).toBe(before);
  });

  it("offers drafting only after the existing workspace grants it", () => {
    const project = readyProject();
    expect(actionFor(project)).toMatchObject({
      kind: "execute",
      action: "generate-prd",
      stage: "drafting",
    });
    project.sources.forEach((source) => {
      source.included = false;
    });
    expect(actionFor(project).kind).toBe("navigate");
  });

  it("respects exact-context draft permission without treating the blocker as resolved", () => {
    const project = readyProject();
    addIntakeBlockers(
      project,
      ["Retention requires the accountable owner's decision."],
      "Readiness",
    );
    recordIntakeDraftOverride(
      project,
      "Draft with the unresolved decision visible.",
      "test-human",
      "Named human",
      project.metadata.updatedAt,
    );
    expect(actionFor(project)).toMatchObject({
      kind: "execute",
      action: "generate-prd",
    });
    expect(project.intakeBlockers[0]?.status).toBe("Open");
    expect(projectWorkspace(project).exportDecision.allowed).toBe(false);
    project.metadata.scopeNotes +=
      " Scope changed after the recorded permission.";
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "resolve-conflict",
    });
  });

  it.each(["GENERATING", "MODEL_REVIEW", "REVISING"] as WorkflowState[])(
    "does not start another operation during %s",
    (state) => {
      const project = createDemoProject();
      project.workflowRuns.at(-1)!.state = state;
      expect(actionFor(project)).toMatchObject({
        kind: "wait",
        id: "wait-for-operation",
      });
    },
  );

  it.each([false, true])(
    "keeps failed runs recoverable with document=%s",
    (hasDocument) => {
      const project = hasDocument
        ? createDemoProject()
        : createDemoStarterProject();
      project.workflowRuns.at(-1)!.state = "FAILED";
      expect(actionFor(project)).toMatchObject({
        kind: "navigate",
        view: hasDocument ? "quality-review" : "readiness",
        id: hasDocument ? "recover-draft" : "recover-discovery",
      });
    },
  );

  it("offers quality review for the current unreviewed version", () => {
    const project = runDemoAction(readyProject(), "generate-prd");
    expect(actionFor(project)).toMatchObject({
      kind: "execute",
      action: "run-review",
    });
  });

  it("limits automatic corrections to eligible findings and never includes human judgment", () => {
    const project = reviewedProject();
    const action = actionFor(project);
    expect(action).toMatchObject({ kind: "execute", action: "revise-prd" });
    if (action.kind !== "execute")
      throw new Error("Expected safe correction action");
    expect(action.findingIds?.length).toBeGreaterThan(0);
    expect(action.findingIds).not.toContain("finding-retention-conflict");
    expect(
      project.reviewFindings.some(
        (finding) => finding.humanJudgmentRequired && finding.status === "Open",
      ),
    ).toBe(true);
    project.workflowRuns.at(-1)!.revisionCount = 2;
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "review-human-finding",
    });
  });

  it("navigates to the exact human finding after safe correction", () => {
    const project = runDemoAction(reviewedProject(), "revise-prd");
    const before = JSON.stringify(project);
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "review-human-finding",
      view: "quality-review",
      target: { kind: "finding", id: "finding-retention-conflict" },
    });
    expect(JSON.stringify(project)).toBe(before);
  });

  it("exposes the existing human handoff after the automatic correction budget is exhausted", () => {
    let project = reviewedProject();
    project.workflowRuns.at(-1)!.revisionCount = 2;
    for (const finding of project.reviewFindings)
      if (finding.humanJudgmentRequired) finding.status = "Overridden";
    const before = JSON.stringify(project);
    const action = actionFor(project);
    expect(action).toMatchObject({
      kind: "execute",
      id: "route-human-review",
      action: "revise-prd",
      findingIds: ["finding-weak-ac"],
    });
    expect(JSON.stringify(project)).toBe(before);
    expect(nextWorkflowActionLabel(action, "es", "BRD")).toContain(
      "Pasar los hallazgos pendientes a revisión humana",
    );

    const document = structuredClone(project.prd);
    const modelCalls = project.modelUsage.length;
    project = runDemoAction(project, "revise-prd", {
      correlationId: "test-exhausted-handoff",
    });
    expect(project.prd).toEqual(document);
    expect(project.prd?.approval).toBeNull();
    expect(project.modelUsage).toHaveLength(modelCalls);
    expect(project.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "review-human-finding",
      target: { kind: "finding", id: "finding-weak-ac" },
    });
  });

  it("does not offer an exhausted correction pass when no eligible finding remains", () => {
    const project = runDemoAction(reviewedProject(), "revise-prd");
    project.workflowRuns.at(-1)!.revisionCount = 2;
    project.reviewFindings.forEach((finding) => {
      finding.status = "Overridden";
    });
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "review-approval",
    });
  });

  it("keeps a missing named reviewer on the explicit approval-requirements target", () => {
    const project = runDemoAction(reviewedProject(), "revise-prd");
    project.reviewFindings.forEach((finding) => {
      finding.status = "Overridden";
    });
    project.metadata.notes = (project.metadata.notes ?? "")
      .split(/\r?\n/)
      .filter(
        (line) =>
          !/^Named (requirements reviewer|BA \/ SME reviewer):/.test(line),
      )
      .join("\n");
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "review-quality",
      view: "quality-review",
      target: { kind: "quality" },
    });
    expect(projectWorkspace(project).approvalReady).toBe(false);
  });

  it.each(["REVISION_REQUIRED", "FINAL_VALIDATION", "BLOCKED"] as const)(
    "finishes %s without rerunning quality after the final finding is resolved",
    (state) => {
      let project = runDemoAction(reviewedProject(), "revise-prd");
      project.reviewFindings.forEach((finding) => {
        finding.status = "Overridden";
      });
      project.workflowRuns.at(-1)!.state = state;
      const action = actionFor(project);
      expect(action).toMatchObject({
        kind: "execute",
        id: "prepare-human-review",
        action: "request-human-review",
      });
      const report = structuredClone(project.qualityReport);
      const document = structuredClone(project.prd);
      const usage = structuredClone(project.modelUsage);
      project = runDemoAction(project, "request-human-review", {
        correlationId: "test-continue-human-review",
      });
      expect(project.qualityReport).toEqual(report);
      expect(project.prd).toEqual(document);
      expect(project.modelUsage).toEqual(usage);
      expect(project.prd?.approval).toBeNull();
      expect(actionFor(project)).toMatchObject({
        kind: "navigate",
        id: "review-approval",
      });
    },
  );

  it("reuses the normal review route for legacy fixable findings saved in human review", () => {
    const project = reviewedProject();
    project.workflowRuns.at(-1)!.state = "HUMAN_REVIEW";
    expect(projectWorkspace(project).quality.status).toBe("reviewed");
    expect(actionFor(project)).toMatchObject({
      kind: "execute",
      id: "review-document",
      action: "run-review",
    });
  });

  it.each(["requirement", "section"] as const)(
    "prioritizes a blocking %s target over unrelated quality guidance",
    (kind) => {
      const project = runDemoAction(reviewedProject(), "revise-prd");
      project.reviewFindings.forEach((finding) => {
        finding.status = "Overridden";
      });
      const workspace = projectWorkspace(project);
      workspace.approvalReady = false;
      workspace.approvalBlockers = [
        {
          id: "policy-gate",
          kind: "approval",
          detail: "The document is not ready for approval.",
          target: { kind: "quality" },
          blocks: "approval",
          priority: 0,
        },
        {
          id: "missing-evidence",
          kind: "evidence",
          detail: "An exact source passage is required.",
          target: { kind, id: "affected-content" },
          blocks: "approval",
          priority: 1,
        },
      ];
      workspace.quality.actions = [
        {
          id: "optional-question",
          code: "answer-question",
          detail: "An optional discovery question remains.",
          relevance: "It does not block approval.",
          target: { kind: "question", id: "optional" },
          priority: 7,
        },
      ];
      expect(nextWorkflowAction(project, workspace)).toMatchObject({
        kind: "navigate",
        id: "review-quality",
        target: { kind, id: "affected-content" },
      });
    },
  );

  it("never auto-approves and exposes explicit preparation only after exact-version approval", () => {
    let project = runDemoAction(reviewedProject(), "revise-prd");
    project.reviewFindings.forEach((finding) => {
      finding.status = "Overridden";
    });
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "review-approval",
      stage: "approval",
    });
    expect(project.prd?.approval).toBeNull();
    project = runDemoAction(project, "approve-prd", {
      actorId: "test-reviewer",
      actorDisplayName: "Named human reviewer",
    });
    expect(actionFor(project)).toMatchObject({
      kind: "execute",
      id: "prepare-exports",
      action: "export",
      view: "exports",
    });
    project = runDemoAction(project, "export");
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "view-exports",
    });
    project.prd!.sections[0]!.content += " A later unapproved change.";
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "review-approval",
    });
    expect(projectWorkspace(project).exportDecision.allowed).toBe(false);
  });

  it("returns to discovery for a saved intake conflict even when a draft exists", () => {
    const project = reviewedProject();
    addIntakeBlockers(
      project,
      ["The updated scope conflicts with the saved evidence."],
      "Readiness",
    );
    expect(actionFor(project)).toMatchObject({
      kind: "navigate",
      id: "resolve-conflict",
      view: "readiness",
    });
  });

  it("names the actual quality destination instead of repeating the same generic step", () => {
    const action = {
      kind: "navigate",
      id: "review-quality",
      view: "quality-review",
      stage: "quality",
    } as const;
    expect(
      nextWorkflowActionLabel(
        { ...action, target: { kind: "requirement", id: "REQ-001" } },
        "es",
        "BRD",
      ),
    ).toBe("Siguiente paso: Revisar requisito REQ-001");
    expect(
      nextWorkflowActionLabel(
        { ...action, target: { kind: "section", id: "section-1" } },
        "en",
        "BRD",
      ),
    ).toBe("Next step: Complete the required section");
    expect(
      nextWorkflowActionLabel(
        { ...action, target: { kind: "quality" } },
        "es",
        "BRD",
      ),
    ).toBe("Siguiente paso: Revisar condiciones de aprobación");
  });

  it("changes only UI copy across EN, ES and the configured artifact label", () => {
    const project = readyProject();
    const before = JSON.stringify(project);
    const action = actionFor(project);
    expect(nextWorkflowActionLabel(action, "en", "BRD")).toBe(
      "Next step: Generate BRD",
    );
    expect(nextWorkflowActionLabel(action, "es", "PRD")).toBe(
      "Siguiente paso: Generar PRD",
    );
    expect(nextWorkflowActionLabel(action, "en", "BRD")).toBe(
      "Next step: Generate BRD",
    );
    expect(JSON.stringify(project)).toBe(before);
  });

  it("resumes from saved state and returns to discovery when a new version starts", () => {
    const project = reviewedProject();
    expect(actionFor(JSON.parse(JSON.stringify(project)))).toEqual(
      actionFor(project),
    );
    const next = startNewVersion(project, {
      reason: "Review the new pilot scope with its owners.",
      actorDisplayName: "App Owner",
    });
    expect(next.prdVersions).toEqual(project.prdVersions);
    expect(actionFor(next)).toMatchObject({
      kind: "execute",
      action: "analyze-readiness",
      stage: "discovery",
    });
  });
});
