import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { projectWorkspace } from "@/lib/ux/workspace";
import { WorkspaceStateSchema } from "@/lib/ux/workspace-schema";
import { calculateQualityReport } from "@/lib/validation/quality-metrics";
import { validateSourceReference } from "@/lib/validation/source-reference";
import { runDemoAction } from "@/lib/workflow";
import { startNewVersion } from "@/lib/workflow/start-new-version";
import {
  addIntakeBlockers,
  recordIntakeDraftOverride,
} from "@/lib/workflow/intake-blockers";

function readyProject() {
  let project = runDemoAction(createDemoStarterProject(), "analyze-readiness");
  for (const question of [...project.clarificationQuestions].filter(
    (entry) => entry.status === "Open",
  ))
    project = runDemoAction(project, "answer-clarification", {
      questionId: question.questionId,
      disposition: "Answered",
      response:
        "The accountable contributor confirms this decision and its evidence.",
    });
  return project;
}

describe("persisted workflow workspace projection", () => {
  it("derives discovery prerequisites without mutating any answers or history", () => {
    const project = createDemoStarterProject();
    project.sources = [];
    const before = JSON.stringify(project);
    const workspace = projectWorkspace(project);
    expect(WorkspaceStateSchema.safeParse(workspace).success).toBe(true);
    expect(workspace.currentStage).toBe("discovery");
    expect(workspace.progress).toEqual({
      completedStages: 0,
      totalStages: 5,
      percent: 0,
    });
    expect(workspace.draftAllowed).toBe(false);
    expect(workspace.draftPrerequisites.map((gap) => gap.kind)).toEqual([
      "source",
      "readiness",
    ]);
    expect(workspace.nextAction?.code).toBe("add-source");
    expect(workspace.quality.status).toBe("unassessed");
    expect(workspace.quality.score).toBeNull();
    expect(JSON.stringify(project)).toBe(before);
  });

  it("resumes the actual saved stage and never infers readiness from answered-looking text", () => {
    const project = runDemoAction(
      createDemoStarterProject(),
      "analyze-readiness",
    );
    project.clarificationAnswers.push({
      answerId: "unsaved-looking-answer",
      questionId: project.clarificationQuestions[0]!.questionId,
      disposition: "Answered",
      response: "This text does not change the recorded question status.",
      answeredBy: "Reviewer",
      answeredAt: project.metadata.updatedAt,
    });
    const workspace = projectWorkspace(project);
    expect(workspace.draftAllowed).toBe(false);
    expect(
      workspace.draftPrerequisites.some((gap) => gap.kind === "question"),
    ).toBe(true);
    const ready = readyProject();
    const resumed = projectWorkspace(JSON.parse(JSON.stringify(ready)));
    expect(resumed.currentStage).toBe("drafting");
    expect(resumed.progress.percent).toBe(20);
    const generating = structuredClone(ready);
    generating.workflowRuns.at(-1)!.state = "GENERATING";
    expect(projectWorkspace(generating).progress.percent).toBe(20);
    expect(resumed.draftAllowed).toBe(true);
    expect(resumed.nextAction?.code).toBe("draft-document");
    ready.sources.forEach((source) => {
      source.included = false;
    });
    expect(projectWorkspace(ready).draftAllowed).toBe(false);
  });

  it("keeps explicitly permitted drafting separate from unresolved sign-off blockers", () => {
    const project = readyProject();
    addIntakeBlockers(
      project,
      ["The retention owner has not confirmed the policy."],
      "Readiness",
    );
    const blocker = project.intakeBlockers[0]!;
    recordIntakeDraftOverride(
      project,
      "Draft with the decision still visibly unresolved.",
      "local-reviewer",
      "Named reviewer",
      project.metadata.updatedAt,
    );
    const before = JSON.stringify(project);
    const workspace = projectWorkspace(project);
    expect(workspace.draftAllowed).toBe(true);
    expect(workspace.approvalBlockers).toContainEqual(
      expect.objectContaining({
        id: blocker.blockerId,
        blocks: "approval",
        target: { kind: "question", id: blocker.questionId },
      }),
    );
    expect(workspace.exportDecision.allowed).toBe(false);
    expect(project.intakeBlockers[0]?.status).toBe("Open");
    expect(JSON.stringify(project)).toBe(before);
    project.metadata.scopeNotes +=
      " A changed scope invalidates the recorded drafting permission.";
    expect(projectWorkspace(project).draftAllowed).toBe(false);
    expect(
      projectWorkspace(project).draftPrerequisites.some(
        (gap) => gap.id === blocker.blockerId,
      ),
    ).toBe(true);
  });

  it("requires a recorded assessment of the exact current version before calling its rating reviewed", () => {
    let project = runDemoAction(readyProject(), "generate-prd");
    let workspace = projectWorkspace(project);
    expect(workspace.quality.status).toBe("provisional");
    expect(workspace.quality.score).toBe(
      calculateQualityReport(project).compositePercent,
    );
    expect(workspace.quality.assessedVersion).toBeNull();
    project = runDemoAction(project, "run-validation");
    workspace = projectWorkspace(project);
    expect(workspace.quality.status).toBe("provisional");
    project = runDemoAction(project, "run-review");
    workspace = projectWorkspace(project);
    expect(workspace.quality.status).toBe("reviewed");
    expect(workspace.quality.assessedVersion).toBe(project.prd?.version);
    project.prd!.sections[0]!.content += " A later edited sentence.";
    workspace = projectWorkspace(project);
    expect(workspace.quality.status).toBe("provisional");
    expect(workspace.approvalReady).toBe(false);
    expect(workspace.progress.percent).toBe(40);
    expect(
      workspace.approvalBlockers.some((gap) => gap.kind === "review"),
    ).toBe(true);
  });

  it("prioritizes concrete critical actions, bounds the list, and links exact affected items", () => {
    const project = createDemoProject();
    const finding = project.reviewFindings[0]!;
    finding.severity = "Critical";
    finding.status = "Open";
    finding.proposedRemediation =
      "Confirm the actual scope with its accountable owner.";
    project.prd!.requirements[0]!.sourceReferences = [];
    project.prd!.sections[0]!.content = "";
    project.prd!.sections[0]!.status = "Empty";
    const before = JSON.stringify(project);
    const workspace = projectWorkspace(project);
    expect(workspace.quality.actions).toHaveLength(3);
    expect(workspace.quality.actions[0]).toMatchObject({
      id: finding.findingId,
      code: "resolve-finding",
      detail: finding.proposedRemediation,
      target: { kind: "finding", id: finding.findingId },
    });
    expect(workspace.gaps).toContainEqual(
      expect.objectContaining({
        kind: "evidence",
        target: expect.objectContaining({
          kind: "requirement",
          id: project.prd!.requirements[0]!.requirementId,
        }),
      }),
    );
    expect(workspace.documentCompleteness.completed).toBeLessThan(
      workspace.documentCompleteness.total,
    );
    expect(JSON.stringify(project)).toBe(before);
  });

  it("never treats an approximate, fabricated, excluded or missing passage as complete evidence", () => {
    const project = createDemoProject();
    const requirement = project.prd!.requirements[0]!;
    const reference = requirement.sourceReferences[0]!;
    const source = project.sources.find(
      (entry) => entry.documentId === reference.documentId,
    )!;
    const chunk = source.chunks.find(
      (entry) => entry.chunkId === reference.chunkId,
    )!;
    reference.shortEvidenceSnippet = chunk.text.slice(0, 80).toUpperCase();
    const workspace = projectWorkspace(project);
    expect(
      workspace.gaps.some(
        (gap) => gap.id === `evidence-${requirement.requirementId}`,
      ),
    ).toBe(true);
    reference.shortEvidenceSnippet = chunk.text.slice(0, 80);
    source.included = false;
    expect(
      projectWorkspace(project).gaps.some(
        (gap) => gap.id === `evidence-${requirement.requirementId}`,
      ),
    ).toBe(true);
    source.included = true;
    reference.shortEvidenceSnippet =
      "A fabricated source claim which is absent from the source.";
    expect(
      projectWorkspace(project).gaps.some(
        (gap) => gap.id === `evidence-${requirement.requirementId}`,
      ),
    ).toBe(true);
  });

  it("explains the exact equal-weight composite and keeps blocking metrics outside score weights", () => {
    const project = createDemoProject();
    project.prd!.requirements[0]!.sourceReferences = [];
    const workspace = projectWorkspace(project);
    const included = workspace.quality.criteria.filter(
      (criterion) => criterion.included,
    );
    const totalWeight = included.reduce(
      (sum, criterion) => sum + criterion.weightPercent,
      0,
    );
    const totalContributions = included.reduce(
      (sum, criterion) => sum + criterion.contributionPercent,
      0,
    );
    expect(totalWeight).toBeCloseTo(100, 8);
    expect(Math.round(totalContributions)).toBe(
      calculateQualityReport(project).compositePercent,
    );
    expect(
      included.every(
        (criterion) => criterion.weightPercent === 100 / included.length,
      ),
    ).toBe(true);
    expect(
      workspace.quality.criteria.find(
        (criterion) => criterion.id === "critical-findings",
      ),
    ).toMatchObject({
      included: false,
      weightPercent: 0,
      contributionPercent: 0,
    });
    expect(workspace.quality.missingEvidenceCount).toBeGreaterThan(0);
  });

  it("keeps stricter literal-excerpt navigation checks separate from canonical approval policy", () => {
    const project = createDemoProject();
    const requirement = project.prd!.requirements[0]!;
    const reference = requirement.sourceReferences[0]!;
    const source = project.sources.find(
      (entry) => entry.documentId === reference.documentId,
    )!;
    const chunk = source.chunks.find(
      (entry) => entry.chunkId === reference.chunkId,
    )!;
    reference.shortEvidenceSnippet = chunk.text.slice(0, 80).toUpperCase();
    expect(chunk.text.includes(reference.shortEvidenceSnippet)).toBe(false);
    expect(validateSourceReference(project, reference)).toEqual([]);
    const workspace = projectWorkspace(project);
    const gapId = `evidence-${requirement.requirementId}`;
    expect(workspace.gaps.find((gap) => gap.id === gapId)).toMatchObject({
      kind: "evidence",
      blocks: "guidance",
    });
    expect(workspace.approvalBlockers.some((gap) => gap.id === gapId)).toBe(
      false,
    );
    expect(workspace.requirementCompleteness.completed).toBeLessThan(
      workspace.requirementCompleteness.total,
    );
    reference.shortEvidenceSnippet = "This quotation is fabricated and absent.";
    expect(
      projectWorkspace(project).gaps.find((gap) => gap.id === gapId)?.blocks,
    ).toBe("approval");
    requirement.sourceReferences = [];
    expect(
      projectWorkspace(project).gaps.find((gap) => gap.id === gapId)?.blocks,
    ).toBe("approval");
  });

  it("refuses to mark approval or export complete based on a status label or high score alone", () => {
    const project = createDemoProject();
    project.prd!.status = "Approved";
    project.prd!.approval = null;
    project.workflowRuns.at(-1)!.state = "EXPORTED";
    project.qualityReport!.compositePercent = 100;
    const workspace = projectWorkspace(project);
    expect(workspace.exportDecision.allowed).toBe(false);
    expect(
      workspace.stages.find((stage) => stage.id === "approval")?.status,
    ).not.toBe("complete");
    expect(
      workspace.stages.find((stage) => stage.id === "export")?.status,
    ).not.toBe("complete");
    expect(project.approvals).toEqual([]);
  });

  it("recognizes actual approval and exact-version export events without making download-history claims", () => {
    let project = runDemoAction(readyProject(), "generate-prd");
    project = runDemoAction(project, "run-validation");
    project = runDemoAction(project, "run-review");
    if (project.workflowRuns.at(-1)?.state === "REVISION_REQUIRED")
      project = runDemoAction(project, "revise-prd");
    project.reviewFindings.forEach((finding) => {
      finding.status = "Overridden";
    });
    project = runDemoAction(project, "approve-prd", {
      actorId: "test-human-reviewer",
      actorDisplayName: "Named human reviewer",
    });
    let workspace = projectWorkspace(project);
    expect(workspace.exportDecision.allowed).toBe(true);
    expect(workspace.currentStage).toBe("export");
    expect(workspace.progress.percent).toBe(80);
    expect(workspace.quality.status).toBe("reviewed");
    expect(
      workspace.stages.find((stage) => stage.id === "approval")?.status,
    ).toBe("complete");
    expect(
      workspace.stages.find((stage) => stage.id === "export")?.status,
    ).toBe("current");
    project = runDemoAction(project, "export");
    workspace = projectWorkspace(project);
    expect(
      workspace.stages.find((stage) => stage.id === "export")?.status,
    ).toBe("complete");
    expect(workspace.progress).toEqual({
      completedStages: 5,
      totalStages: 5,
      percent: 100,
    });
    const nextCycle = startNewVersion(project, {
      reason: "Revisit the scope with fresh stakeholder evidence.",
    });
    expect(projectWorkspace(nextCycle).progress.percent).toBe(0);
    expect(nextCycle.prdVersions).toEqual(project.prdVersions);
    const originalRun = project.auditEvents.at(-1)!.runId;
    project.auditEvents.at(-1)!.runId = "previous-cycle";
    expect(projectWorkspace(project).progress.percent).toBe(80);
    project.auditEvents.at(-1)!.runId = originalRun;
    project.auditEvents.at(-1)!.relatedArtifactVersion = "0.0";
    expect(
      projectWorkspace(project).stages.find((stage) => stage.id === "export")
        ?.status,
    ).toBe("current");
  });

  it("checks current canonical trust failures even when a stored score and finding statuses look passing", () => {
    let project = runDemoAction(readyProject(), "generate-prd");
    project = runDemoAction(project, "run-validation");
    project = runDemoAction(project, "run-review");
    project.workflowRuns.at(-1)!.state = "HUMAN_REVIEW";
    project.reviewFindings.forEach((finding) => {
      finding.status = "Overridden";
    });
    project.prd!.requirements[0]!.sourceReferences[0]!.shortEvidenceSnippet =
      "This claimed excerpt is not in the saved evidence.";
    project.prdVersions.at(-1)!.snapshot = structuredClone(project.prd!);
    project.qualityReport = calculateQualityReport(project);
    const workspace = projectWorkspace(project);
    expect(workspace.quality.score).toBeGreaterThanOrEqual(75);
    expect(workspace.approvalReady).toBe(false);
    expect(
      workspace.approvalBlockers.some((gap) => gap.kind === "finding"),
    ).toBe(true);
    expect(workspace.exportDecision.allowed).toBe(false);
  });
});
