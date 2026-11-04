import { describe, expect, it } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import type { ReviewFinding } from "@/lib/schemas";
import { validateCanonicalProject } from "@/lib/validation";
import {
  evaluateJiraPublication,
  evaluatePrdApproval,
  InvalidWorkflowTransitionError,
  isEligibleForTargetedRevision,
  isTransitionAllowed,
  runDemoAction,
  transitionWorkflow,
} from "@/lib/workflow";

describe("workflow state policy", () => {
  it("offers targeted revision for actionable requirement or section findings", () => {
    const finding = createDemoProject().reviewFindings[2]!;
    expect(isEligibleForTargetedRevision(finding)).toBe(true);
    expect(
      isEligibleForTargetedRevision({
        ...finding,
        findingId: "section-only",
        affectedRequirementIds: [],
      }),
    ).toBe(true);
    expect(
      isEligibleForTargetedRevision({
        ...finding,
        findingId: "unscoped",
        affectedSection: null,
        affectedRequirementIds: [],
      }),
    ).toBe(false);
    expect(
      isEligibleForTargetedRevision({
        ...finding,
        findingId: "human-decision",
        humanJudgmentRequired: true,
      }),
    ).toBe(false);
  });

  it("allows only explicit transitions and records an audit event", () => {
    const run = createDemoProject().workflowRuns[0];
    if (!run) throw new Error("Fixture run missing");
    expect(isTransitionAllowed("SOURCES_INGESTED", "READINESS_ANALYZED")).toBe(
      true,
    );
    expect(isTransitionAllowed("SOURCES_INGESTED", "APPROVED")).toBe(false);
    expect(isTransitionAllowed("BLOCKED", "READY_TO_GENERATE")).toBe(true);
    expect(() =>
      transitionWorkflow(run, {
        newState: "APPROVED",
        timestamp: "2026-01-15T16:00:00.000Z",
        actorType: "System",
        actorId: "test",
        reason: "Invalid shortcut",
        correlationId: "corr-test",
      }),
    ).toThrow(InvalidWorkflowTransitionError);

    const result = transitionWorkflow(run, {
      newState: "READINESS_ANALYZED",
      timestamp: "2026-01-15T16:00:00.000Z",
      actorType: "System",
      actorId: "test",
      reason: "Validated sources",
      correlationId: "corr-test",
    });
    expect(result.run.state).toBe("READINESS_ANALYZED");
    expect(result.auditEvent.previousState).toBe("SOURCES_INGESTED");
    expect(run.state).toBe("SOURCES_INGESTED");
  });

  it("runs the complete demo flow without mutating the source project", () => {
    const original = createDemoProject();
    let project = original;
    const actions = [
      "analyze-readiness",
      "answer-clarification",
      "generate-prd",
      "run-validation",
      "run-review",
      "revise-prd",
      "approve-prd",
      "export",
      "jira-dry-run",
    ] as const;
    for (const action of actions) project = runDemoAction(project, action);
    expect(original.workflowRuns.at(-1)?.state).toBe("SOURCES_INGESTED");
    expect(project.workflowRuns.at(-1)?.state).toBe("JIRA_DRY_RUN");
    expect(project.workflowRuns.at(-1)?.revisionCount).toBe(1);
    expect(project.prd?.version).toBe("1.0-approved");
    expect(project.prd?.approval?.actorType).toBe("Human");
    expect(project.prd?.approval?.actorDisplayName).toBe(
      "Mariana Lopez, Domain SME",
    );
    expect(
      project.prd?.sections
        .filter((section) => section.content.trim())
        .every((section) => section.status === "Approved"),
    ).toBe(true);
    expect(
      project.prd?.requirements
        .filter((requirement) => requirement.status !== "Rejected")
        .every(
          (requirement) =>
            requirement.reviewStatus === "Reviewed" &&
            requirement.humanApprovalStatus === "Approved",
        ),
    ).toBe(true);
    expect(
      project.reviewFindings.some((finding) => finding.status === "Open"),
    ).toBe(false);
    expect(project.auditEvents.length).toBeGreaterThan(
      original.auditEvents.length,
    );

    const transitionCount = project.workflowRuns.at(-1)?.transitions.length;
    const auditCount = project.auditEvents.length;
    project = runDemoAction(project, "jira-dry-run");
    expect(project.workflowRuns.at(-1)?.state).toBe("JIRA_DRY_RUN");
    expect(project.workflowRuns.at(-1)?.transitions).toHaveLength(
      transitionCount ?? 0,
    );
    expect(project.auditEvents).toHaveLength(auditCount);
  });

  it("hydrates deterministic artifacts only when a clean demo reaches their steps", () => {
    let project = createDemoProject();
    const projectId = "project-new-demo";
    project.metadata.projectId = projectId;
    project.sources.forEach((source) => (source.projectId = projectId));
    project.sources = project.sources.slice(0, 1);
    project.readiness = null;
    project.clarificationQuestions = [];
    project.clarificationAnswers = [];
    project.prd = null;
    project.prdVersions = [];
    project.reviewFindings = [];
    project.qualityReport = null;
    project.jiraWorkItems = [];
    project.approvals = [];
    project.modelUsage = [];
    project.workflowRuns[0]!.projectId = projectId;
    project.auditEvents.forEach((event) => (event.projectId = projectId));

    project = runDemoAction(project, "analyze-readiness");
    expect(project.workflowRuns.at(-1)?.state).toBe("CLARIFICATION_REQUIRED");
    expect(project.clarificationQuestions).toHaveLength(10);
    expect(
      project.clarificationQuestions.every(
        (question) => question.projectId === projectId,
      ),
    ).toBe(true);

    project = runDemoAction(project, "answer-clarification", {
      questionId: "cq-retention",
    });
    for (const question of project.clarificationQuestions.filter(
      (question) => question.status === "Open",
    )) {
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response: "The accountable contributor confirms this intake decision.",
      });
    }
    project = runDemoAction(project, "generate-prd");
    expect(project.workflowRuns.at(-1)?.state).toBe("GENERATED");
    expect(project.prd?.projectId).toBe(projectId);
    expect(project.prdVersions).toHaveLength(1);
    expect(project.prdVersions[0]?.projectId).toBe(projectId);
    expect(
      validateCanonicalProject(project).filter(
        (finding) =>
          finding.severity === "Critical" &&
          finding.category === "Source reference",
      ),
    ).toHaveLength(0);
  });

  it("keeps a readiness blocker gated when the response is only an assumption", () => {
    let project = runDemoAction(createDemoProject(), "analyze-readiness");
    const run = project.workflowRuns.at(-1)!;
    const blocked = transitionWorkflow(run, {
      newState: "BLOCKED",
      timestamp: "2026-01-15T16:05:00.000Z",
      actorType: "System",
      actorId: "readiness-gate",
      reason: "Critical source conflict",
      correlationId: "corr-blocked-readiness",
    });
    project.workflowRuns[project.workflowRuns.length - 1] = blocked.run;
    project = runDemoAction(project, "answer-clarification");
    expect(project.workflowRuns.at(-1)?.state).toBe("BLOCKED");
    expect(
      project.clarificationQuestions.some((item) => item.status === "Open"),
    ).toBe(false);
  });

  it("does not clear an unlinked blocked decision merely because every Critical question is answered", () => {
    let project = runDemoAction(createDemoProject(), "analyze-readiness");
    const blocked = transitionWorkflow(project.workflowRuns.at(-1)!, {
      newState: "BLOCKED",
      timestamp: "2026-01-15T16:05:00.000Z",
      actorType: "System",
      actorId: "readiness-gate",
      reason: "Critical source conflict",
      correlationId: "corr-blocked-readiness",
    });
    project.workflowRuns[project.workflowRuns.length - 1] = blocked.run;
    project = runDemoAction(project, "answer-clarification", {
      disposition: "Answered",
      response: "The named human owner selected the documented pilot rule.",
    });
    expect(project.workflowRuns.at(-1)?.state).toBe("BLOCKED");
  });

  it("blocks approval when a Critical finding remains open", () => {
    let project = createDemoProject();
    project = runDemoAction(project, "analyze-readiness");
    project = runDemoAction(project, "answer-clarification");
    project = runDemoAction(project, "generate-prd");
    project = runDemoAction(project, "run-validation");
    project = runDemoAction(project, "request-human-review");
    const critical: ReviewFinding = {
      findingId: "critical-test",
      severity: "Critical",
      category: "Traceability",
      affectedSection: null,
      affectedRequirementIds: [],
      explanation: "Fabricated citation",
      evidence: ["Missing chunk"],
      proposedRemediation: "Correct the citation",
      humanJudgmentRequired: false,
      source: "Deterministic",
      status: "Open",
    };
    project.reviewFindings.push(critical);
    expect(evaluatePrdApproval(project)).toEqual(
      expect.objectContaining({ allowed: false }),
    );
    expect(() => runDemoAction(project, "approve-prd")).toThrow(/Critical/);
  });

  it("blocks approval while a safe AI remediation remains available", () => {
    let project = createDemoProject();
    project = runDemoAction(project, "analyze-readiness");
    project = runDemoAction(project, "answer-clarification");
    project = runDemoAction(project, "generate-prd");
    project = runDemoAction(project, "run-validation");
    project = runDemoAction(project, "request-human-review");
    const decision = evaluatePrdApproval(project);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed)
      expect(decision.reasons.join(" ")).toMatch(/AI remediation/i);
  });

  it("enforces the BRD Quality Guide, source coverage, and named reviewer", () => {
    let project = runDemoAction(createDemoProject(), "analyze-readiness");
    project = runDemoAction(project, "answer-clarification");
    project = runDemoAction(project, "generate-prd");
    project = runDemoAction(project, "run-validation");
    project = runDemoAction(project, "request-human-review");
    project.reviewFindings.forEach((finding) => {
      finding.status = "Resolved";
    });
    if (!project.qualityReport || !project.prd)
      throw new Error("Fixture quality report or BRD missing");

    project.qualityReport.compositePercent = 74;
    let decision = evaluatePrdApproval(project);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed)
      expect(decision.reasons.join(" ")).toMatch(/score must reach 75/i);

    project.qualityReport.compositePercent = 75;
    project.prd.requirements[0]!.sourceReferences = [];
    decision = evaluatePrdApproval(project);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed)
      expect(decision.reasons.join(" ")).toMatch(/identified source passage/i);

    project.prd.requirements[0]!.sourceReferences =
      project.prd.requirements[1]!.sourceReferences;
    project.metadata.notes = project.metadata.notes?.replace(
      /\n\nNamed requirements reviewer:[^\n]*/,
      "",
    );
    decision = evaluatePrdApproval(project);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed)
      expect(decision.reasons.join(" ")).toMatch(
        /named App Owner or Product Owner/i,
      );
  });

  it("rechecks required sections and mandatory requirements at approval time", () => {
    const readyForApproval = () => {
      let project = runDemoAction(createDemoProject(), "analyze-readiness");
      project = runDemoAction(project, "answer-clarification");
      project = runDemoAction(project, "generate-prd");
      project = runDemoAction(project, "run-validation");
      return runDemoAction(project, "request-human-review");
    };

    const missingSection = readyForApproval();
    if (!missingSection.prd) throw new Error("Fixture PRD missing");
    missingSection.prd.sections = missingSection.prd.sections.filter(
      (section) => section.sectionId !== "risks-and-mitigations",
    );
    expect(validateCanonicalProject(missingSection)).toContainEqual(
      expect.objectContaining({
        findingId: "section-missing-risks-and-mitigations",
        severity: "Critical",
      }),
    );
    expect(() => runDemoAction(missingSection, "approve-prd")).toThrow(
      /Approval is waiting on 1 required BRD check/i,
    );

    const invalidRequirement = readyForApproval();
    const mustRequirement = invalidRequirement.prd?.requirements.find(
      (requirement) => requirement.requirementId === "REQ-SEC-001",
    );
    if (!mustRequirement) throw new Error("Fixture requirement missing");
    mustRequirement.acceptanceCriteria = [];
    expect(validateCanonicalProject(invalidRequirement)).toContainEqual(
      expect.objectContaining({
        category: "Non-negotiable requirement",
        affectedRequirementIds: [mustRequirement.requirementId],
      }),
    );
    expect(() => runDemoAction(invalidRequirement, "approve-prd")).toThrow(
      /Approval is waiting on 1 required BRD check/i,
    );
  });

  it("requires a human-approved PRD and work items for Jira publication", () => {
    const project = createDemoProject();
    const decision = evaluateJiraPublication(project);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed)
      expect(decision.reasons.join(" ")).toMatch(
        /human approval|human-approved/i,
      );
  });

  it("does not mark a broken Jira hierarchy as a successful dry run", () => {
    let project = createDemoProject();
    project = runDemoAction(project, "analyze-readiness");
    project = runDemoAction(project, "answer-clarification");
    project = runDemoAction(project, "generate-prd");
    project = runDemoAction(project, "run-validation");
    project = runDemoAction(project, "run-review");
    project = runDemoAction(project, "revise-prd");
    project = runDemoAction(project, "approve-prd");
    project.jiraWorkItems[1]!.parentExternalId = "MISSING-EPIC";
    expect(() => runDemoAction(project, "jira-dry-run")).toThrow(
      /Jira dry run failed/,
    );
    expect(project.workflowRuns.at(-1)?.state).toBe("APPROVED");
  });
});
