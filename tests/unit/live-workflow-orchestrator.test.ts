import { describe, expect, it, vi } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import {
  createSpanishDemoBrd,
  SPANISH_DEMO_CHANNEL_REVISION,
} from "@/fixtures/demo-brd-spanish";
import { MockModelProvider, runLiveModelAction } from "@/lib/ai";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { isEligibleForTargetedRevision, runDemoAction } from "@/lib/workflow";
import {
  authoredFixtureWire,
  buildAuthoredEvidenceCatalogue,
} from "@/lib/ai/authored-evidence";

function freshLiveProject(): CanonicalProject {
  const project = createDemoProject();
  const timestamp = "2026-07-20T12:00:00.000Z";
  project.metadata.demoMode = false;
  project.metadata.updatedAt = timestamp;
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
  project.workflowRuns = [
    {
      runId: "run-live-test",
      projectId: project.metadata.projectId,
      state: "SOURCES_INGESTED",
      startedAt: timestamp,
      completedAt: null,
      revisionCount: 0,
      blockedReason: null,
      transitions: [],
    },
  ];
  project.auditEvents = [
    {
      eventId: "audit-live-test-reset",
      projectId: project.metadata.projectId,
      runId: "run-live-test",
      previousState: null,
      newState: "SOURCES_INGESTED",
      timestamp,
      actorType: "System",
      actorId: "test",
      reason: "Prepared an isolated live-model workflow test.",
      relatedArtifactVersion: null,
      modelCallId: null,
      correlationId: "test-live-reset",
      metadata: {},
    },
  ];
  return CanonicalProjectSchema.parse(project);
}

function revisionReadyProject() {
  const project = createDemoProject();
  project.metadata.demoMode = false;
  const run = project.workflowRuns.at(-1);
  if (!run || !project.prd) throw new Error("Demo fixture is incomplete.");
  run.state = "REVISION_REQUIRED";
  run.completedAt = null;
  project.prd.status = "Human review required";
  project.prd.approval = null;
  for (const requirement of project.prd.requirements) {
    requirement.humanApprovalStatus = "Not approved";
  }
  const finding = project.reviewFindings.find(
    (candidate) => candidate.findingId === "finding-weak-ac",
  );
  if (!finding) throw new Error("Target review finding is missing.");
  finding.status = "Open";
  finding.humanJudgmentRequired = false;
  return { project, finding };
}

describe("live workflow orchestration", () => {
  it("preserves material source questions and expands discovery beyond the demo pair", async () => {
    const readiness = createDemoProject().readiness;
    const baseQuestion = readiness?.clarificationQuestions[0];
    if (!readiness || !baseQuestion)
      throw new Error("Demo readiness fixture is incomplete.");
    const priorities = [
      "Low",
      "Critical",
      "Medium",
      "High",
      "Critical",
      "Low",
      "High",
    ] as const;
    let promptVersion = "";
    let systemPrompt = "";
    const provider = new MockModelProvider((request) => {
      promptVersion = request.promptVersion;
      systemPrompt = request.systemPrompt;
      return {
        ...readiness,
        clarificationQuestions: priorities.map((priority, index) => ({
          ...baseQuestion,
          questionId: `cq-speed-${index + 1}`,
          priority,
        })),
      };
    });

    const project = await runLiveModelAction(
      freshLiveProject(),
      "analyze-readiness",
      provider,
    );

    expect(
      project.clarificationQuestions
        .filter((question) => question.questionId.startsWith("cq-speed"))
        .map(({ questionId }) => questionId),
    ).toEqual([
      "cq-speed-2",
      "cq-speed-5",
      "cq-speed-4",
      "cq-speed-7",
      "cq-speed-3",
      "cq-speed-1",
      "cq-speed-6",
    ]);
    expect(
      project.clarificationQuestions
        .filter((question) => question.questionId.startsWith("cq-speed"))
        .map(({ priority }) => priority),
    ).toEqual(["Critical", "Critical", "High", "High", "Medium", "Low", "Low"]);
    expect(
      project.clarificationQuestions.every((question) =>
        [
          "Business Analyst",
          "Product Owner",
          "Architect",
          "Risk or Control Reviewer",
        ].includes(question.targetRole),
      ),
    ).toBe(true);
    expect(promptVersion).toBe("readiness-v5");
    expect(systemPrompt).toContain(
      "Return up to twelve focused clarification questions",
    );
    expect(systemPrompt).toContain(
      "Respect each source's supplied authority and inclusion status",
    );
    expect(systemPrompt).toContain("code-versus-document mismatches");
    expect(systemPrompt).toContain("targetRole");
    expect(systemPrompt).not.toMatch(
      /fictional|non-authoritative|illustrative/i,
    );
  });

  it("caps the active BRD review at two automatic fixes and one human decision", async () => {
    const project = createDemoProject();
    const run = project.workflowRuns.at(-1);
    const baseFinding = project.reviewFindings[0];
    if (!run || !baseFinding || !project.prd) {
      throw new Error("Demo review fixture is incomplete.");
    }
    project.metadata.demoMode = false;
    project.reviewFindings = [];
    project.qualityReport = null;
    project.modelUsage = [];
    run.state = "DETERMINISTIC_VALIDATION";
    run.completedAt = null;

    const candidate = (
      findingId: string,
      severity: "Critical" | "High" | "Medium" | "Low",
      humanJudgmentRequired: boolean,
    ) => ({
      ...structuredClone(baseFinding),
      findingId,
      severity,
      humanJudgmentRequired,
    });
    const provider = new MockModelProvider(() => ({
      findings: [
        candidate("auto-low", "Low", false),
        candidate("auto-critical", "Critical", false),
        candidate("auto-medium", "Medium", false),
        candidate("auto-high", "High", false),
        candidate("human-low", "Low", true),
        candidate("human-critical", "Critical", true),
      ],
      summary: "A bounded review result for the BRD demo path.",
    }));

    const reviewed = await runLiveModelAction(project, "run-review", provider);
    const modelFindings = reviewed.reviewFindings.filter(
      (finding) => finding.source === "Model review",
    );

    expect(
      modelFindings
        .filter((finding) => !finding.humanJudgmentRequired)
        .map((finding) => finding.severity),
    ).toEqual(["Critical", "High"]);
    expect(
      modelFindings
        .filter((finding) => finding.humanJudgmentRequired)
        .map((finding) => finding.severity),
    ).toEqual(["Critical"]);
  });

  it("uses the provider only in valid states and keeps generated artifacts unapproved", async () => {
    const provider = new MockModelProvider();
    let project = await runLiveModelAction(
      freshLiveProject(),
      "analyze-readiness",
      provider,
      { correlationId: "request-live-readiness" },
    );

    expect(project.workflowRuns.at(-1)?.state).toBe("CLARIFICATION_REQUIRED");
    expect(
      project.clarificationQuestions.every(
        (question) => question.status === "Open",
      ),
    ).toBe(true);
    expect(
      project.workflowRuns
        .at(-1)
        ?.transitions.find((transition) => transition.modelCallId)?.modelCallId,
    ).toBe("mock-readiness-001");
    expect(project.auditEvents.at(-2)?.correlationId).toBe(
      "request-live-readiness",
    );

    for (const question of [...project.clarificationQuestions]) {
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        response: "Test answer requiring later human verification.",
        disposition: "Answered",
      });
    }
    expect(project.workflowRuns.at(-1)?.state).toBe("READY_TO_GENERATE");

    project = await runLiveModelAction(project, "generate-prd", provider);
    expect(project.prd?.status).toBe("Draft");
    expect(project.prd?.approval).toBeNull();
    expect(project.prd?.promptVersion).toBe("brd-authoring-evidence-v6");
    expect(project.modelUsage.at(-1)?.promptVersion).toBe(
      "brd-authoring-evidence-v6",
    );
    expect(
      project.prd?.requirements.every(
        (requirement) => requirement.humanApprovalStatus === "Not approved",
      ),
    ).toBe(true);
    expect(
      project.prd?.decisions.every(
        (decision) =>
          decision.status === "Proposed" &&
          decision.decidedBy === null &&
          decision.decidedAt === null,
      ),
    ).toBe(true);
    expect(project.modelUsage).toHaveLength(2);
    expect(project.modelUsage.every((usage) => usage.simulated)).toBe(true);
  });

  it("rejects an invalid state before invoking the provider", async () => {
    const provider = new MockModelProvider();
    const generate = vi.spyOn(provider, "generate");
    await expect(
      runLiveModelAction(freshLiveProject(), "generate-prd", provider),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(generate).not.toHaveBeenCalled();
  });

  it("escalates after two revisions without paying for another model call", async () => {
    const { project, finding } = revisionReadyProject();
    const run = project.workflowRuns.at(-1);
    if (!run) throw new Error("Workflow run is missing.");
    run.revisionCount = 2;
    const provider = new MockModelProvider();
    const generate = vi.spyOn(provider, "generate");

    const result = await runLiveModelAction(project, "revise-prd", provider, {
      findingIds: [finding.findingId],
    });

    expect(generate).not.toHaveBeenCalled();
    expect(result.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    expect(
      result.reviewFindings.find(
        (candidate) => candidate.findingId === finding.findingId,
      )?.humanJudgmentRequired,
    ).toBe(true);
  });

  it("normalizes dangling relationship IDs without discarding valid source evidence", async () => {
    let project = await runLiveModelAction(
      freshLiveProject(),
      "analyze-readiness",
      new MockModelProvider(),
    );
    for (const question of [...project.clarificationQuestions]) {
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        response: "Human answer.",
        disposition: "Answered",
      });
    }

    const fixturePrd = createDemoProject().prd;
    const source = project.sources.find(
      (candidate) => candidate.included && candidate.chunks.length > 0,
    );
    const chunk = source?.chunks[0];
    if (!fixturePrd || !source || !chunk)
      throw new Error("The authoring test fixture is incomplete.");
    const { changeLog: _changeLog, ...authoredPrd } =
      structuredClone(fixturePrd);
    void _changeLog;
    for (const section of authoredPrd.sections) section.requirementIds = [];
    const requirement = authoredPrd.requirements[0]!;
    requirement.sourceReferences = [
      {
        documentId: source.documentId,
        chunkId: chunk.chunkId,
        pageNumber: chunk.pageNumber,
        sectionHeading: chunk.sectionHeading,
        shortEvidenceSnippet: chunk.text.slice(0, 300),
        sourceAuthority: source.authority,
      },
    ];
    requirement.dependencies.push("dependency-not-real");
    requirement.relatedRisks.push("risk-not-real");
    requirement.openQuestions.push("question-not-real");
    authoredPrd.openQuestions[0]?.affectedRequirementIds.push("REQ-NOT-REAL");

    project = await runLiveModelAction(
      project,
      "generate-prd",
      new MockModelProvider(() => authoredPrd),
    );
    const normalizedRequirement = project.prd?.requirements[0];
    expect(normalizedRequirement?.sourceReferences).toHaveLength(1);
    expect(normalizedRequirement?.inference).toBe(false);
    expect(normalizedRequirement?.dependencies).not.toContain(
      "dependency-not-real",
    );
    expect(normalizedRequirement?.relatedRisks).not.toContain("risk-not-real");
    expect(normalizedRequirement?.openQuestions).not.toContain(
      "question-not-real",
    );
    expect(project.prd?.openQuestions[0]?.affectedRequirementIds).not.toContain(
      "REQ-NOT-REAL",
    );
    const linkedRequirementIds = new Set(
      project.prd?.sections.flatMap((section) => section.requirementIds) ?? [],
    );
    expect(
      project.prd?.requirements.every((candidate) =>
        linkedRequirementIds.has(candidate.requirementId),
      ),
    ).toBe(true);
    project = runDemoAction(project, "run-validation");

    expect(
      project.reviewFindings.filter(
        (finding) =>
          finding.severity === "Critical" &&
          ["Source reference", "Reference integrity"].includes(
            finding.category,
          ),
      ),
    ).toEqual([]);
  });

  it.each(["unknown handle", "free citation"])(
    "rejects %s without changing the current draft or hiding rejected evidence",
    async (kind) => {
      let project = await runLiveModelAction(
        freshLiveProject(),
        "analyze-readiness",
        new MockModelProvider(),
      );
      for (const question of [...project.clarificationQuestions])
        project = runDemoAction(project, "answer-clarification", {
          questionId: question.questionId,
          response: "Recorded accountable fixture response.",
          disposition: "Answered",
        });
      const catalogue = buildAuthoredEvidenceCatalogue(project);
      const wire = authoredFixtureWire(createDemoProject().prd!, catalogue);
      const malicious = structuredClone(wire);
      if (kind === "unknown handle")
        malicious.sections[0]!.referenceHandles = ["ev-fabricated-source"];
      else
        Object.assign(malicious.requirements[0]!, {
          sourceReferences: [{ shortEvidenceSnippet: "Invented evidence." }],
        });
      const before = structuredClone(project);
      await expect(
        runLiveModelAction(
          project,
          "generate-prd",
          new MockModelProvider(() => malicious),
        ),
      ).rejects.toMatchObject({
        code: "EXTERNAL_SERVICE_ERROR",
        providerCode: "MALFORMED_OUTPUT",
        usage: { outcome: "Failure" },
      });
      expect(project).toEqual(before);
      expect(project.prd).toBeNull();
      expect(project.prdVersions).toEqual([]);
    },
  );

  it("assigns application-owned review IDs and drops unknown requirement links", async () => {
    const provider = new MockModelProvider();
    let project = await runLiveModelAction(
      freshLiveProject(),
      "analyze-readiness",
      provider,
    );
    for (const question of [...project.clarificationQuestions]) {
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        response: "Human answer.",
        disposition: "Answered",
      });
    }
    project = await runLiveModelAction(project, "generate-prd", provider);
    project = runDemoAction(project, "run-validation");
    const existingId = project.reviewFindings[0]?.findingId ?? "existing";
    const requirementId = project.prd?.requirements[0]?.requirementId;
    if (!requirementId) throw new Error("Generated requirement is missing.");
    const reviewProvider = new MockModelProvider(() => ({
      findings: [
        {
          ...createDemoProject().reviewFindings[0]!,
          findingId: existingId,
          severity: "Medium" as const,
          humanJudgmentRequired: false,
          affectedRequirementIds: [requirementId, "REQ-NOT-REAL"],
        },
      ],
      summary: "One normalized test finding.",
    }));

    project = await runLiveModelAction(project, "run-review", reviewProvider);
    const modelFinding = project.reviewFindings.find(
      (finding) => finding.source === "Model review",
    );
    expect(modelFinding?.findingId).not.toBe(existingId);
    expect(modelFinding?.affectedRequirementIds).toEqual([requirementId]);
    expect(project.workflowRuns.at(-1)?.state).toBe("REVISION_REQUIRED");
  });

  it("generates the Jira backlog through the live provider boundary", async () => {
    let project = createDemoProject();
    for (const action of [
      "analyze-readiness",
      "answer-clarification",
      "generate-prd",
      "run-validation",
      "run-review",
      "revise-prd",
      "approve-prd",
    ] as const) {
      project = runDemoAction(project, action);
    }
    project.metadata.demoMode = false;
    project.jiraWorkItems = [];
    project.modelUsage = [];

    project = await runLiveModelAction(
      project,
      "generate-jira",
      new MockModelProvider(),
    );

    expect(project.jiraWorkItems.length).toBeGreaterThan(0);
    expect(project.jiraWorkItems.some((item) => item.workType === "Epic")).toBe(
      true,
    );
    expect(
      project.jiraWorkItems.some((item) => item.workType === "Story"),
    ).toBe(true);
    expect(
      new Set(project.jiraWorkItems.map((item) => item.externalId)).size,
    ).toBe(project.jiraWorkItems.length);
    expect(
      project.jiraWorkItems.every(
        (item) =>
          item.reviewStatus === "Draft" &&
          item.humanApprovalStatus === "Not approved" &&
          item.publicationStatus === "Not published",
      ),
    ).toBe(true);
    expect(project.modelUsage.at(-1)?.workflowStep).toBe("jira");
    expect(project.auditEvents.at(-1)?.actorType).toBe("Model");
  });

  it("merges only targeted requirement edits from a schema-valid full PRD", async () => {
    const { project, finding } = revisionReadyProject();
    if (!project.prd) throw new Error("Demo fixture is incomplete.");
    const reusedChangeId = "CHG-01";
    project.prd.changeLog.push({
      changeId: reusedChangeId,
      before: "Existing requirement wording",
      after: "Previously revised requirement wording",
      reason: "Previously recorded targeted revision.",
      findingIdsAddressed: [],
      requirementIdMapping: {},
    });
    const previousPrd = structuredClone(project.prd);
    const { changeLog: _changeLog, ...revisedPrd } = structuredClone(
      project.prd,
    );
    void _changeLog;
    revisedPrd.title = "Unrelated model title drift";
    const target = revisedPrd.requirements.find(
      (requirement) => requirement.requirementId === "REQ-FUN-003",
    );
    const untargeted = revisedPrd.requirements.filter(
      (requirement) => requirement.requirementId !== "REQ-FUN-003",
    );
    const [drifted, omitted] = untargeted;
    const criterion = target?.acceptanceCriteria[0];
    const sourceReference = target?.sourceReferences[0];
    if (!target || !criterion || !sourceReference || !drifted || !omitted) {
      throw new Error("Revision fixture requirements are incomplete.");
    }
    const before = criterion.statement;
    criterion.statement =
      "Given a supported digital channel, when consent is submitted, then the recorded choice and evidence are confirmed.";
    target.sourceReferences = [sourceReference];
    drifted.requirementStatement = "Unrelated requirement drift.";
    revisedPrd.requirements = revisedPrd.requirements.filter(
      (requirement) => requirement.requirementId !== omitted.requirementId,
    );
    revisedPrd.requirements.push({
      ...structuredClone(drifted),
      requirementId: "REQ-FUN-999",
    });

    const projectAfterRevision = await runLiveModelAction(
      project,
      "revise-prd",
      new MockModelProvider(() => ({
        revisedPrd,
        changes: [
          {
            changeId: reusedChangeId,
            before,
            after: criterion.statement,
            reason: "Make the selected acceptance criterion observable.",
            findingIdsAddressed: [finding.findingId],
            requirementIdMapping: [
              {
                fromRequirementId: target.requirementId,
                toRequirementIds: [target.requirementId],
              },
            ],
          },
        ],
        unresolvedFindingIds: [],
      })),
      { findingIds: [finding.findingId] },
    );

    expect(projectAfterRevision.prd?.title).toBe(previousPrd.title);
    expect(
      projectAfterRevision.prd?.requirements.find(
        (requirement) => requirement.requirementId === target.requirementId,
      )?.acceptanceCriteria[0]?.statement,
    ).toBe(criterion.statement);
    expect(
      projectAfterRevision.prd?.requirements.find(
        (requirement) => requirement.requirementId === drifted.requirementId,
      ),
    ).toEqual(
      previousPrd.requirements.find(
        (requirement) => requirement.requirementId === drifted.requirementId,
      ),
    );
    expect(
      projectAfterRevision.prd?.requirements.some(
        (requirement) => requirement.requirementId === omitted.requirementId,
      ),
    ).toBe(true);
    expect(
      projectAfterRevision.prd?.requirements.some(
        (requirement) => requirement.requirementId === "REQ-FUN-999",
      ),
    ).toBe(false);
    expect(
      projectAfterRevision.prd?.requirements.find(
        (requirement) => requirement.requirementId === target.requirementId,
      )?.sourceReferences,
    ).toEqual([sourceReference]);
    expect(
      projectAfterRevision.reviewFindings.find(
        (candidate) => candidate.findingId === finding.findingId,
      )?.status,
    ).toBe("Resolved");
    expect(projectAfterRevision.workflowRuns.at(-1)?.state).toBe(
      "HUMAN_REVIEW",
    );
    expect(projectAfterRevision.prd?.changeLog.at(-1)?.changeId).toBe(
      "change-mock-revision-001-001",
    );
  });

  it("rejects revision language drift without translating or relabeling the saved BRD", async () => {
    const { project, finding } = revisionReadyProject();
    const previous = structuredClone(project.prd!);
    const { changeLog: _changeLog, ...revisedPrd } = structuredClone(previous);
    void _changeLog;
    revisedPrd.language = "Spanish";
    let systemPrompt = "";
    let promptVersion = "";
    const provider = new MockModelProvider((request) => {
      systemPrompt = request.systemPrompt;
      promptVersion = request.promptVersion;
      return {
        revisedPrd,
        changes: [],
        unresolvedFindingIds: [finding.findingId],
      };
    });

    const result = await runLiveModelAction(project, "revise-prd", provider, {
      findingIds: [finding.findingId],
    });

    expect(promptVersion).toBe("brd-targeted-revision-evidence-v5");
    expect(systemPrompt).toContain("`previousPrd.language`");
    expect(systemPrompt).toContain("Preserve unaffected content verbatim");
    expect(result.prd).toEqual(previous);
    expect(project.prd).toEqual(previous);
    expect(result.modelUsage.at(-1)).toMatchObject({
      outcome: "Failure",
      workflowStep: "revision",
      promptVersion: "brd-targeted-revision-evidence-v5",
    });
    expect(
      result.reviewFindings.find(
        (candidate) => candidate.findingId === finding.findingId,
      ),
    ).toMatchObject({ humanJudgmentRequired: true, status: "Open" });
    expect(result.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    expect(result.approvals).toEqual(project.approvals);
  });

  it("applies a Spanish targeted revision while preserving untouched prose and evidence", async () => {
    const { project, finding } = revisionReadyProject();
    project.metadata.outputLanguage = "Spanish";
    project.prd = createSpanishDemoBrd();
    project.prd.status = "Human review required";
    project.prd.approval = null;
    const previous = structuredClone(project.prd);
    const { changeLog: _changeLog, ...revisedPrd } = structuredClone(previous);
    void _changeLog;
    const target = revisedPrd.requirements.find(
      (requirement) => requirement.requirementId === "REQ-FUN-003",
    )!;
    const criterion = target.acceptanceCriteria[0]!;
    const before = criterion.statement;
    const { reason, ...criterionCopy } = SPANISH_DEMO_CHANNEL_REVISION;
    Object.assign(criterion, criterionCopy);
    let inputLanguage = "";
    const provider = new MockModelProvider((request) => {
      const input = JSON.parse(request.input);
      inputLanguage = input.project.outputLanguage;
      expect(input.previousPrd.language).toBe("Spanish");
      return {
        revisedPrd,
        changes: [
          {
            changeId: "synthetic-spanish-change",
            before,
            after: criterion.statement,
            reason,
            findingIdsAddressed: [finding.findingId],
            requirementIdMapping: [],
          },
        ],
        unresolvedFindingIds: [],
      };
    });
    const result = await runLiveModelAction(project, "revise-prd", provider, {
      findingIds: [finding.findingId],
    });

    expect(inputLanguage).toBe("Spanish");
    expect(result.modelUsage.at(-1)).toMatchObject({
      outcome: "Success",
      promptVersion: "brd-targeted-revision-evidence-v5",
    });
    expect(result.prd!.language).toBe("Spanish");
    expect(result.prd!.sections).toEqual(previous.sections);
    expect(
      result.prd!.requirements.filter(
        (requirement) => requirement.requirementId !== target.requirementId,
      ),
    ).toEqual(
      previous.requirements.filter(
        (requirement) => requirement.requirementId !== target.requirementId,
      ),
    );
    expect(
      result.prd!.requirements.find(
        (requirement) => requirement.requirementId === target.requirementId,
      )!.acceptanceCriteria[0]!.statement,
    ).toBe(SPANISH_DEMO_CHANNEL_REVISION.statement);
    expect(result.prd!.changeLog.at(-1)?.reason).toBe(
      SPANISH_DEMO_CHANNEL_REVISION.reason,
    );
    expect(result.prd!.approval).toBeNull();
    expect(project.prd).toEqual(previous);
  });

  it("accepts an in-place requirement fix without a redundant ID mapping", async () => {
    const { project, finding } = revisionReadyProject();
    if (!project.prd) throw new Error("Demo fixture is incomplete.");
    const { changeLog: _changeLog, ...revisedPrd } = structuredClone(
      project.prd,
    );
    void _changeLog;
    const target = revisedPrd.requirements.find(
      (requirement) => requirement.requirementId === "REQ-FUN-003",
    );
    const criterion = target?.acceptanceCriteria[0];
    if (!target || !criterion) {
      throw new Error("Revision fixture requirement is incomplete.");
    }
    const before = criterion.statement;
    criterion.statement =
      "Given a supported digital channel, when consent is submitted, then the recorded choice and evidence are confirmed.";

    const result = await runLiveModelAction(
      project,
      "revise-prd",
      new MockModelProvider(() => ({
        revisedPrd,
        changes: [
          {
            changeId: "model-change-in-place",
            before,
            after: criterion.statement,
            reason: "Make the selected acceptance criterion observable.",
            findingIdsAddressed: [finding.findingId],
            requirementIdMapping: [],
          },
        ],
        unresolvedFindingIds: [],
      })),
      { findingIds: [finding.findingId] },
    );

    expect(
      result.prd?.requirements.find(
        (requirement) => requirement.requirementId === target.requirementId,
      )?.acceptanceCriteria[0]?.statement,
    ).toBe(criterion.statement);
    expect(
      result.reviewFindings.find(
        (candidate) => candidate.findingId === finding.findingId,
      )?.status,
    ).toBe("Resolved");
    expect(result.modelUsage.at(-1)?.outcome).toBe("Success");
    expect(result.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
  });

  it("merges only the targeted PRD section fields for a section finding", async () => {
    const { project, finding } = revisionReadyProject();
    if (!project.prd) throw new Error("Demo fixture is incomplete.");
    const previousPrd = structuredClone(project.prd);
    const previousSection = previousPrd.sections.find(
      (section) => section.sectionId === "service-requirements",
    );
    const previousUntargeted = previousPrd.sections.find(
      (section) => section.sectionId === "executive-summary",
    );
    if (!previousSection || !previousUntargeted) {
      throw new Error("Section revision fixture is incomplete.");
    }
    const sectionFinding = {
      ...structuredClone(finding),
      findingId: "finding-section-nfr",
      affectedSection: `${previousSection.title}; Source appendix`,
      affectedRequirementIds: [],
      explanation: "The NFR section lacks measurable service targets.",
      proposedRemediation: "Add the supplied measurable service targets.",
    };
    project.reviewFindings.push(sectionFinding);
    const { changeLog: _changeLog, ...revisedPrd } = structuredClone(
      project.prd,
    );
    void _changeLog;
    const target = revisedPrd.sections.find(
      (section) => section.sectionId === previousSection.sectionId,
    );
    const untargeted = revisedPrd.sections.find(
      (section) => section.sectionId === previousUntargeted.sectionId,
    );
    const sourceReference = target?.sourceReferences[0];
    if (!target || !untargeted || !sourceReference) {
      throw new Error("Section revision source fixture is incomplete.");
    }
    const revisedContent =
      "The service must meet the supplied availability, response-time, recovery, accessibility, and monitoring targets.";
    target.content = revisedContent;
    target.status = "Approved";
    target.title = "Unrelated model title drift";
    target.order += 10;
    target.requirementLevel = "Optional";
    target.requirementIds = [];
    target.sourceReferences = [sourceReference];
    untargeted.content = "Unrelated section drift.";

    const result = await runLiveModelAction(
      project,
      "revise-prd",
      new MockModelProvider(() => ({
        revisedPrd,
        changes: [
          {
            changeId: "model-section-change",
            before: previousSection.content,
            after: revisedContent,
            reason: "Make the selected NFR section measurable.",
            findingIdsAddressed: [sectionFinding.findingId],
            requirementIdMapping: [],
          },
        ],
        unresolvedFindingIds: [],
      })),
      { findingIds: [sectionFinding.findingId] },
    );
    const revisedSection = result.prd?.sections.find(
      (section) => section.sectionId === previousSection.sectionId,
    );

    expect(revisedSection).toMatchObject({
      title: previousSection.title,
      order: previousSection.order,
      requirementLevel: previousSection.requirementLevel,
      requirementIds: previousSection.requirementIds,
      content: revisedContent,
      status: "Complete",
      sourceReferences: previousSection.sourceReferences,
    });
    expect(
      result.prd?.sections.find(
        (section) => section.sectionId === previousUntargeted.sectionId,
      )?.content,
    ).toBe(previousUntargeted.content);
    expect(result.prd?.requirements).toEqual(previousPrd.requirements);
    expect(
      result.reviewFindings.find(
        (candidate) => candidate.findingId === sectionFinding.findingId,
      )?.status,
    ).toBe("Resolved");
  });

  it("routes an unresolved AI revision to human review after one pass", async () => {
    const { project, finding } = revisionReadyProject();
    if (!project.prd) throw new Error("Demo fixture is incomplete.");
    const { changeLog: _changeLog, ...unchangedPrd } = structuredClone(
      project.prd,
    );
    void _changeLog;

    const result = await runLiveModelAction(
      project,
      "revise-prd",
      new MockModelProvider(() => ({
        revisedPrd: unchangedPrd,
        changes: [],
        unresolvedFindingIds: [finding.findingId],
      })),
      { findingIds: [finding.findingId] },
    );
    const remaining = result.reviewFindings.find(
      (candidate) => candidate.findingId === finding.findingId,
    );

    expect(result.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    expect(remaining).toMatchObject({
      status: "Open",
      humanJudgmentRequired: true,
    });
    expect(isEligibleForTargetedRevision(remaining!)).toBe(false);
  });

  it("routes an unsafe no-diff revision to human review", async () => {
    const { project, finding } = revisionReadyProject();
    if (!project.prd) throw new Error("Demo fixture is incomplete.");

    const { changeLog: _changeLog, ...unchangedPrd } = structuredClone(
      project.prd,
    );
    void _changeLog;
    const provider = new MockModelProvider(() => ({
      revisedPrd: unchangedPrd,
      changes: [
        {
          changeId: "change-without-diff",
          before: "No material change",
          after: "No material change",
          reason: "A fabricated change claim must not resolve a finding.",
          findingIdsAddressed: [finding.findingId],
          requirementIdMapping: [
            {
              fromRequirementId: "REQ-FUN-003",
              toRequirementIds: ["REQ-FUN-003"],
            },
          ],
        },
      ],
      unresolvedFindingIds: [],
    }));

    const result = await runLiveModelAction(project, "revise-prd", provider, {
      findingIds: [finding.findingId],
    });

    const remaining = result.reviewFindings.find(
      (candidate) => candidate.findingId === finding.findingId,
    );
    expect(result.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    expect(result.prd?.requirements).toEqual(project.prd.requirements);
    expect(result.modelUsage.at(-1)).toMatchObject({
      outcome: "Failure",
      workflowStep: "revision",
    });
    expect(remaining?.humanJudgmentRequired).toBe(true);
    expect(isEligibleForTargetedRevision(remaining!)).toBe(false);
    expect(
      result.auditEvents.some((event) =>
        event.reason.includes("routed to human review"),
      ),
    ).toBe(true);
  });
});
