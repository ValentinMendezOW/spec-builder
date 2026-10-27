import { describe, expect, it } from "vitest";

import {
  agentExecutionStatus,
  apiMessage,
  eligibleRevisionFindingIds,
  normalizeProject,
  qualityMetricPercent,
  reviewedCitationRepairs,
  workflowStage,
  workflowStepDestination,
  workflowStepSelection,
} from "@/components/SpecBuilderApp";

describe("SpecBuilder quality normalization", () => {
  it("offers one passage navigation label while retaining distinct literal evidence excerpts", () => {
    const references = [
      {
        documentId: "source-review",
        chunkId: "passage-scope",
        pageNumber: null,
        sectionHeading: "Scope",
        sourceAuthority: "Authoritative",
        shortEvidenceSnippet: "The first scope boundary is confirmed.",
      },
      {
        documentId: "source-review",
        chunkId: "passage-scope",
        pageNumber: null,
        sectionHeading: "Scope",
        sourceAuthority: "Authoritative",
        shortEvidenceSnippet: "The second scope boundary remains deferred.",
      },
    ];
    const canonical = {
      metadata: { projectId: "multi-excerpt-evidence" },
      prd: {
        version: "0.1",
        requirements: [
          { requirementId: "scope-review", sourceReferences: references },
        ],
      },
      clarificationQuestions: [
        { questionId: "scope-question", sourceReferences: references },
      ],
    };
    const original = structuredClone(canonical);
    const project = normalizeProject(canonical);
    expect(project.requirements[0]?.citations).toEqual([
      "source-review / passage-scope",
    ]);
    expect(project.questions[0]?.sourceReferences).toEqual(references);
    expect(canonical).toEqual(original);
  });

  it("retains open intake blockers independently from scoped drafting permission", () => {
    const blocker = {
      blockerId: "intake-retention",
      projectId: "intake-review",
      runId: "run-intake",
      origin: "Readiness",
      description: "The accountable owner must confirm retention.",
      questionId: "question-retention",
      targetRole: "Risk or Control Reviewer",
      sourceReferences: [],
      inputFingerprint: "a".repeat(64),
      status: "Open",
      resolutions: [],
    };
    const override = {
      overrideId: "draft-permission",
      blockerIds: [blocker.blockerId],
      rationale:
        "Create an early draft while retaining the open owner decision.",
      actorId: "business-analyst",
      actorDisplayName: "Business Analyst",
      createdAt: "2026-10-13T22:00:00.000Z",
      inputFingerprint: blocker.inputFingerprint,
    };
    const project = normalizeProject({
      metadata: { projectId: blocker.projectId },
      readiness: { criticalBlockers: [blocker.description] },
      intakeBlockers: [blocker],
      intakeDraftOverride: override,
      workflowRuns: [{ state: "READY_TO_GENERATE" }],
    });
    expect(project.intakeBlockers).toEqual([blocker]);
    expect(project.intakeBlockers[0]?.status).toBe("Open");
    expect(project.criticalBlockers).toEqual([blocker.description]);
    expect(project.intakeDraftOverride).toEqual(override);
    expect(project.approval).toBe("Draft");
    expect(project.currentExportApproval.allowed).toBe(false);
    expect(
      normalizeProject({
        metadata: { projectId: blocker.projectId },
        readiness: { criticalBlockers: [blocker.description] },
        intakeBlockers: [{ ...blocker, status: "Resolved" }],
      }).intakeBlockers,
    ).toEqual([]);
  });

  it("uses validated server export decisions and denies absent or malformed approval projections", () => {
    const denied = normalizeProject({
      metadata: { projectId: "draft-exports" },
      prd: { version: "0.1", status: "Not approved" },
    });
    expect(denied.approval).toBe("Draft");
    expect(denied.currentExportApproval.allowed).toBe(false);
    expect(
      normalizeProject({
        metadata: { projectId: "malformed-export-gate" },
        currentExportApproval: { allowed: "yes", reason: "" },
      }).currentExportApproval.allowed,
    ).toBe(false);
    const serverGate = {
      allowed: false,
      reason:
        "The current document differs from its approved version snapshot.",
    };
    expect(
      normalizeProject({
        metadata: { projectId: "changed-approved-draft" },
        prd: { version: "1.0-approved", status: "Approved" },
        currentExportApproval: serverGate,
      }).currentExportApproval,
    ).toEqual(serverGate);
  });

  it("shows canonical provisional section ratings without inventing a completed quality review", () => {
    const sectionScore = {
      sectionId: "scope",
      title: "Scope",
      scorePercent: 75,
      rating: "Good",
      criteria: [{ label: "Traceable requirements", passed: true }],
      relatedFindingIds: [],
    };
    const project = normalizeProject({
      metadata: { projectId: "provisional-section-quality" },
      prd: { version: "0.1", sections: [], requirements: [] },
      qualityReport: null,
      draftSectionScores: [sectionScore],
    });
    expect(project.sectionScores).toEqual([sectionScore]);
    expect(project.hasQualityReport).toBe(false);
    expect(project.qualityScore).toBe(0);
    expect(
      normalizeProject({
        metadata: { projectId: "invalid-provisional-score" },
        draftSectionScores: [{ ...sectionScore, scorePercent: 101 }],
      }).sectionScores,
    ).toEqual([]);
  });

  it("keeps canonical readiness facts separate from post-PRD quality", () => {
    const project = normalizeProject({
      metadata: { projectId: "readiness-test" },
      readiness: {
        analyzedAt: "2026-07-22T14:00:00.000Z",
        confirmedInformation: ["Client segment", "Primary journey"],
        missingInformation: ["Pilot owner"],
        contradictions: ["Retention period conflict"],
        ambiguities: ["Manual queue ownership"],
        nonBlockingGaps: ["Support hours"],
        missingNonFunctionalAreas: ["Recovery target"],
        criticalBlockers: ["Retention period conflict"],
      },
      prd: null,
      qualityReport: null,
    });

    expect(project.readinessFacts).toEqual({
      analyzedAt: "2026-07-22T14:00:00.000Z",
      confirmedCount: 2,
      missingCount: 1,
      contradictionCount: 1,
      gapCount: 2,
      missingNfrCount: 1,
    });
    expect(project.qualityScore).toBe(0);
  });

  it("uses the agent-selected stakeholder role for each clarification", () => {
    const project = normalizeProject({
      metadata: { projectId: "stakeholder-routing" },
      clarificationQuestions: [
        {
          questionId: "question-api-owner",
          projectId: "stakeholder-routing",
          question: "Who owns the Dossier API timeout decision?",
          priority: "High",
          affectedSection: "Systems and integration context",
          affectedRequirementId: null,
          targetRole: "Architect",
          rationale: "The code and architecture memo differ.",
          status: "Open",
        },
      ],
    });

    expect(project.questions[0]?.owner).toBe("Architect");
  });

  it("uses the canonical composite and falls back to zero before a review exists", () => {
    const metadata = { projectId: "quality-test" };

    const preGeneration = normalizeProject({
      metadata,
      prd: null,
      qualityReport: null,
    });
    expect(preGeneration.qualityScore).toBe(0);
    expect(preGeneration.hasPrd).toBe(false);
    expect(preGeneration.hasQualityReport).toBe(false);
    expect(preGeneration.version).toBe("Not generated");
    expect(
      normalizeProject({
        metadata,
        prd: { version: "0.2" },
        qualityReport: { compositePercent: 73, metrics: [] },
      }).qualityScore,
    ).toBe(73);
    expect(qualityMetricPercent(0, 0)).toBe(100);
    expect(Number.isFinite(qualityMetricPercent(0, 0))).toBe(true);
  });

  it("hides persisted Jira quality metrics from the active BRD scope", () => {
    const project = normalizeProject({
      metadata: { projectId: "brd-quality" },
      prd: { version: "0.1", sections: [], requirements: [] },
      qualityReport: {
        compositePercent: 90,
        metrics: [
          {
            label: "Requirement traceability",
            numerator: 9,
            denominator: 10,
            status: "Good",
          },
          {
            label: "Jira readiness",
            numerator: 0,
            denominator: 1,
            status: "Blocked",
          },
        ],
      },
    });

    expect(project.quality.map((metric) => metric.label)).toEqual([
      "Requirement traceability",
    ]);
  });

  it("derives agent execution status from recorded model usage", () => {
    const project = normalizeProject({
      metadata: { projectId: "agent-status", name: "Agent status" },
      modelUsage: [
        {
          usageId: "usage-readiness",
          workflowStep: "readiness",
          outcome: "Success",
        },
      ],
      workflowRuns: [{ state: "HUMAN_REVIEW" }],
      prd: { version: "0.1", sections: [], requirements: [] },
      qualityReport: { compositePercent: 80, metrics: [] },
    });

    expect(agentExecutionStatus(project, "readiness")).toBe("Completed");
    expect(agentExecutionStatus(project, "review")).toBe("Completed");
    expect(agentExecutionStatus(project, "revision")).toBe("Not needed");
    expect(agentExecutionStatus(project, "jira")).toBe("Ready");
  });

  it("ends the active journey at BRD sign-off and keeps future destinations dormant", () => {
    expect(workflowStage("DRAFT_INTAKE")).toBe(0);
    expect(workflowStage("SOURCES_INGESTED")).toBe(1);
    expect(workflowStage("BLOCKED")).toBe(3);
    expect(
      workflowStage("BLOCKED", {
        hasPrd: true,
        approval: "Approved",
        jiraCount: 7,
      }),
    ).toBe(5);
    expect(workflowStage("REVISION_REQUIRED")).toBe(4);
    expect(workflowStage("HUMAN_REVIEW")).toBe(5);
    expect(workflowStage("JIRA_DRY_RUN")).toBe(5);
    expect(workflowStepDestination(4, false)).toBe("readiness");
    expect(workflowStepDestination(4, true)).toBe("quality-review");
    expect(workflowStepDestination(5, true)).toBe("quality-review");
    expect(workflowStepDestination(6, true)).toBe("prd-workspace");
  });

  it("retains the exact selected step when workflow buttons share a destination", () => {
    expect(workflowStepDestination(2, true)).toBe("readiness");
    expect(workflowStepDestination(3, true)).toBe("readiness");
    expect(workflowStepSelection("readiness", 5, true, 2)).toBe(2);
    expect(workflowStepSelection("readiness", 5, true, 3)).toBe(3);
    expect(workflowStepDestination(4, true)).toBe("quality-review");
    expect(workflowStepDestination(5, true)).toBe("quality-review");
    expect(workflowStepSelection("quality-review", 5, true, 4)).toBe(4);
    expect(workflowStepSelection("quality-review", 5, true, 5)).toBe(5);
    expect(workflowStepSelection("readiness", 4, false, 4)).toBe(4);
  });

  it("derives sidebar selection from the view and rejects stale or disabled step selections", () => {
    expect(workflowStepSelection("dashboard", 4, true)).toBe(4);
    expect(workflowStepSelection("project-setup", 5, true, 3)).toBe(0);
    expect(workflowStepSelection("sources", 5, true, 2)).toBe(1);
    expect(workflowStepSelection("readiness", 2, false)).toBe(2);
    expect(workflowStepSelection("readiness", 3, false)).toBe(3);
    expect(workflowStepSelection("readiness", 5, true, 4)).toBe(3);
    expect(workflowStepSelection("prd-workspace", 5, true, 2)).toBe(4);
    expect(workflowStepSelection("quality-review", 4, true, 5)).toBe(4);
    expect(workflowStepSelection("quality-review", 5, true, 2)).toBe(5);
    expect(workflowStepSelection("readiness", 1, false, 3)).toBeNull();
    expect(workflowStepSelection("quality-review", 3, false, 5)).toBeNull();
    expect(workflowStepSelection("settings", 5, true, 4)).toBeNull();
    expect(workflowStepSelection("run-history", 5, true, 3)).toBeNull();
    expect(workflowStepSelection("readiness", 5, true, 6)).toBe(3);
  });

  it("presents the compatibility PRD object as a BRD with ordered section content", () => {
    const project = normalizeProject({
      metadata: { projectId: "onboarding-demo", name: "Digital onboarding" },
      prd: {
        version: "0.1",
        title: "Digital Onboarding PRD",
        sections: [
          {
            sectionId: "scope",
            title: "Scope",
            order: 1,
            status: "Draft",
            content: "Retail mobile onboarding is in scope.",
            requirementIds: ["REQ-FUN-001"],
          },
          {
            sectionId: "summary",
            title: "Executive summary",
            order: 0,
            status: "Complete",
            content: "Create a compliant onboarding journey.",
            requirementIds: [],
          },
        ],
      },
    });

    expect(project.prdTitle).toBe("Digital Onboarding BRD");
    expect(project.prdSections.map((section) => section.title)).toEqual([
      "Executive summary",
      "Scope",
    ]);
    expect(project.prdSections[1]?.content).toContain("Retail mobile");
  });

  it("keeps extracted source sections available to the in-app viewer", () => {
    const project = normalizeProject({
      metadata: { projectId: "source-viewer" },
      sources: [
        {
          documentId: "source-1",
          filename: "product-brief.docx",
          chunks: [
            {
              chunkId: "chunk-1",
              sectionHeading: "Decision context",
              pageNumber: 2,
              text: "The pilot supports a cross-channel dossier.",
            },
          ],
        },
      ],
    });

    expect(project.sources[0]?.contentBlocks).toEqual([
      {
        id: "chunk-1",
        heading: "Decision context",
        pageNumber: 2,
        text: "The pilot supports a cross-channel dossier.",
      },
    ]);
  });

  it("turns a reviewed source match into an in-place citation repair", () => {
    const project = normalizeProject({
      metadata: { projectId: "citation-repair" },
      sources: [
        {
          documentId: "src-policy",
          filename: "policy.md",
          included: true,
          chunks: [
            {
              chunkId: "src-policy-c002",
              text: "Retrieve the dossier by application and party identifiers.",
            },
          ],
        },
      ],
      prd: {
        version: "0.1",
        sections: [],
        requirements: [
          {
            requirementId: "REQ-FUN-001",
            requirementStatement: "Retrieve the existing dossier.",
            sourceReferences: [],
          },
        ],
      },
      reviewFindings: [
        {
          findingId: "finding-citation",
          severity: "Medium",
          status: "Overridden",
          affectedRequirementIds: ["REQ-FUN-001"],
          evidence: ["Use the reviewed source src-policy-c002."],
          humanJudgmentRequired: true,
        },
      ],
    });

    expect(reviewedCitationRepairs(project)).toEqual([
      {
        requirementId: "REQ-FUN-001",
        sourceChunkId: "src-policy-c002",
      },
    ]);
  });

  it("surfaces the exact readiness decision for one-click approval", () => {
    const decision =
      "The data owner must confirm whether consent evidence is retained for five or seven years.";
    const project = normalizeProject({
      metadata: { projectId: "blocked-readiness" },
      readiness: { criticalBlockers: [decision] },
      workflowRuns: [{ state: "BLOCKED" }],
    });

    expect(project.state).toBe("BLOCKED");
    expect(project.criticalBlockers).toEqual([decision]);
  });

  it("offers revision only for open requirement findings that are safe to edit", () => {
    const project = normalizeProject({
      metadata: { projectId: "revision-eligibility" },
      reviewFindings: [
        {
          findingId: "safe-finding",
          severity: "High",
          status: "Open",
          affectedRequirementIds: ["REQ-001"],
          humanJudgmentRequired: false,
        },
        {
          findingId: "human-finding",
          severity: "Critical",
          status: "Open",
          affectedRequirementIds: ["REQ-002"],
          humanJudgmentRequired: true,
        },
        {
          findingId: "section-finding",
          severity: "Medium",
          status: "Open",
          affectedSection: "Decision log",
          affectedRequirementIds: [],
          humanJudgmentRequired: false,
        },
        {
          findingId: "resolved-finding",
          severity: "High",
          status: "Resolved",
          affectedRequirementIds: ["REQ-003"],
          humanJudgmentRequired: false,
        },
      ],
    });

    expect(eligibleRevisionFindingIds(project.findings)).toEqual([
      "safe-finding",
      "section-finding",
    ]);
  });

  it("presents an approved inferred requirement as a human-approved assumption", () => {
    const project = normalizeProject({
      metadata: { projectId: "approved-assumption" },
      prd: {
        version: "1.0-approved",
        status: "Approved",
        sections: [
          {
            sectionId: "glossary",
            title: "Glossary",
            order: 0,
            requirementLevel: "Optional",
            status: "Empty",
            content: "",
            requirementIds: [],
          },
        ],
        requirements: [
          {
            requirementId: "REQ-NFR-001",
            title: "Pilot support target",
            inference: true,
            status: "Confirmed",
            humanApprovalStatus: "Approved",
            sourceReferences: [],
            acceptanceCriteria: [],
          },
        ],
      },
    });

    expect(project.prdSections[0]?.requirementLevel).toBe("Optional");
    expect(project.requirements[0]?.status).toBe("Human-approved");
  });

  it("shows safe API detail while replacing opaque internal errors", () => {
    expect(
      apiMessage(
        { error: { code: "CONFLICT", message: "The project already exists." } },
        "Creation failed.",
      ),
    ).toBe("The project already exists.");
    expect(
      apiMessage(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Request validation failed.",
            details: { fieldErrors: { jiraProjectKey: ["Invalid format"] } },
          },
        },
        "Creation failed.",
      ),
    ).toBe("Request validation failed. jiraProjectKey: Invalid format");
    expect(
      apiMessage(
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "The operation could not be completed.",
          },
        },
        "The PRD project could not be created. Retry once.",
      ),
    ).toBe("The BRD project could not be created. Retry once.");
    expect(
      apiMessage(
        {
          error: {
            code: "CONFLICT",
            message:
              "Select at least one open requirement-level finding that does not require human judgment.",
          },
        },
        "Revision failed.",
      ),
    ).toBe(
      "No safe automated edit is available. Review the open findings and record a human decision.",
    );
  });
});
