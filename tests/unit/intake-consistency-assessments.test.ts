import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { buildAuthoredEvidenceCatalogue } from "@/lib/ai/authored-evidence";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import {
  decodeIntakeConsistencyReview,
  intakeConsistencyFixtureWire,
  recordedIntakeResolutionCatalogue,
} from "@/lib/ai/intake-consistency-evidence";
import { MockModelProvider } from "@/lib/ai/mock-model-provider";
import { LiveModelCallError } from "@/lib/ai/workflow-orchestrator";
import { IntakeConsistencySchema } from "@/lib/schemas/canonical";
import {
  addIntakeBlockers,
  refreshIntakeBlockers,
  resolveIntakeBlocker,
} from "@/lib/workflow/intake-blockers";
import { runDemoAction } from "@/lib/workflow/run-demo-action";

function resolvedIntake() {
  let project = createDemoStarterProject();
  project.metadata.demoMode = false;
  project.workflowRuns.at(-1)!.state = "BLOCKED";
  project.readiness = {
    ...createDemoProject().readiness!,
    projectId: project.metadata.projectId,
    contradictions: [],
    criticalBlockers: [
      "The document artifact must be explicitly identified.",
      "The standalone resume lifecycle needs an accountable decision.",
      "The monthly availability denominator needs an explicit decision.",
    ],
    clarificationQuestions: [],
  };
  addIntakeBlockers(project, project.readiness.criticalBlockers, "Readiness");
  refreshIntakeBlockers(project);
  for (const blocker of [...project.intakeBlockers])
    project = resolveIntakeBlocker(project, {
      blockerId: blocker.blockerId,
      inputFingerprint: project.intakeBlockers.find(
        (entry) => entry.blockerId === blocker.blockerId,
      )!.inputFingerprint,
      response:
        "The named human contributor confirms this specific release decision.",
      evidence:
        "The contributor reviewed the selected policy passage and recorded the decision.",
      confirmed: true,
      actorId: "named-test-contributor",
      actorDisplayName: "Named test contributor",
    });
  const catalogue = buildAuthoredEvidenceCatalogue(project);
  const recorded = recordedIntakeResolutionCatalogue(project);
  const wire = intakeConsistencyFixtureWire(
    {
      ...project.readiness!,
      contradictions: [],
      criticalBlockers: [],
      clarificationQuestions: [],
    },
    catalogue,
  );
  wire.assessments = recorded.map((choice, index) => ({
    classification: "Recorded resolution",
    resolutionHandle: choice.handle,
    observation: [
      "No unresolved direct contradiction remains; the earlier artifact ambiguity has been resolved.",
      "The standalone resume lifecycle is clarified and the existing decision remains recorded.",
      "The planned-outage denominator is explicitly resolved by the contributor decision.",
    ][index]!,
  }));
  return { project, catalogue, recorded, wire };
}

function question(
  projectId: string,
  handle: string,
  priority: "Critical" | "High" = "Critical",
) {
  const {
    sourceReferences: _refs,
    status: _status,
    ...base
  } = createDemoProject().readiness!.clarificationQuestions[0]!;
  void _refs;
  void _status;
  return {
    ...base,
    projectId,
    questionId: "provider-new-archive-conflict",
    question:
      "Which archive result is authoritative when the two named owners disagree?",
    rationale:
      "Two incompatible current archive contracts require a fresh accountable decision.",
    purpose: "Contradiction" as const,
    priority,
    targetRole: "Architect" as const,
    affectedSection: "Archive integration",
    affectedRequirementId: "REQ-ARCHIVE-1",
    stakeholderId: null,
    referenceHandles: [handle],
  };
}

describe("typed current conflicts and recorded human decisions", () => {
  it.each(["owner", "section", "purpose", "evidence"] as const)(
    "preserves a standalone question's changed %s as new Open review context",
    async (field) => {
      const project = createDemoStarterProject();
      project.metadata.demoMode = false;
      project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
      const catalogue = buildAuthoredEvidenceCatalogue(project);
      const wire = intakeConsistencyFixtureWire(
        {
          ...createDemoProject().readiness!,
          projectId: project.metadata.projectId,
          contradictions: [],
          criticalBlockers: [],
          clarificationQuestions: [],
        },
        catalogue,
      );
      wire.clarificationQuestions = [
        {
          ...question(
            project.metadata.projectId,
            catalogue.choices[0]!.handle,
            "High",
          ),
          purpose: "Source gap",
        },
      ];
      const first = await checkIntakeConsistency(
        project,
        new MockModelProvider(() => wire),
      );
      const answered = runDemoAction(first, "answer-clarification", {
        questionId: first.clarificationQuestions[0]!.questionId,
        disposition: "Answered",
        response:
          "The named human owner confirms this source gap in its exact original context.",
      });
      const changedQuestion = wire.clarificationQuestions[0]!;
      if (field === "owner") changedQuestion.targetRole = "Business Analyst";
      if (field === "section")
        changedQuestion.affectedSection = "Privacy and retention controls";
      if (field === "purpose") changedQuestion.purpose = "Scope";
      if (field === "evidence")
        changedQuestion.referenceHandles = [catalogue.choices[1]!.handle];
      const changed = await checkIntakeConsistency(
        answered,
        new MockModelProvider(() => wire),
      );
      expect(changed.workflowRuns.at(-1)!.state).toBe("CLARIFICATION_REQUIRED");
      expect(changed.clarificationQuestions).toHaveLength(2);
      expect(changed.clarificationQuestions[0]!.status).toBe("Answered");
      expect(changed.clarificationQuestions[1]).toMatchObject({
        status: "Open",
        targetRole: changedQuestion.targetRole,
        affectedSection: changedQuestion.affectedSection,
        purpose: changedQuestion.purpose,
        sourceReferences: [
          catalogue.choices.find(
            (entry) => entry.handle === changedQuestion.referenceHandles[0],
          )!.reference,
        ],
      });
      expect(changed.clarificationAnswers).toEqual(
        answered.clarificationAnswers,
      );
      expect(changed.approvals).toEqual([]);
    },
  );

  it.each(["Active conflict", "Source gap"] as const)(
    "keeps materially changed %s question context open while deduplicating identical answered questions independently of provider IDs",
    async (kind) => {
      const project = createDemoStarterProject();
      project.metadata.demoMode = false;
      project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
      const catalogue = buildAuthoredEvidenceCatalogue(project);
      const wire = intakeConsistencyFixtureWire(
        {
          ...createDemoProject().readiness!,
          projectId: project.metadata.projectId,
          contradictions: [],
          criticalBlockers: [],
          clarificationQuestions: [],
        },
        catalogue,
      );
      wire.clarificationQuestions = [
        question(
          project.metadata.projectId,
          catalogue.choices[0]!.handle,
          "High",
        ),
      ];
      if (kind === "Active conflict")
        wire.assessments = [
          {
            classification: "Active conflict",
            description:
              "The archive owners disagree about the current result contract.",
            questionIndex: 0,
          },
        ];
      else wire.clarificationQuestions[0]!.purpose = "Source gap";
      const first = await checkIntakeConsistency(
        project,
        new MockModelProvider(() => wire),
      );
      const answered = runDemoAction(first, "answer-clarification", {
        questionId: first.clarificationQuestions[0]!.questionId,
        disposition: "Answered",
        response:
          "The named owner confirms the primary archive decision in this exact context.",
      });
      wire.clarificationQuestions[0]!.questionId =
        "provider-renamed-identical-question";
      const identical = await checkIntakeConsistency(
        answered,
        new MockModelProvider(() => wire),
      );
      expect(identical.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
      expect(identical.clarificationQuestions).toHaveLength(1);
      expect(identical.clarificationQuestions[0]!.status).toBe("Answered");
      wire.clarificationQuestions[0]!.rationale =
        "A separate fallback archive result has incompatible semantics outside that recorded decision.";
      wire.clarificationQuestions[0]!.affectedRequirementId =
        "REQ-FALLBACK-ARCHIVE";
      const changed = await checkIntakeConsistency(
        answered,
        new MockModelProvider(() => wire),
      );
      expect(changed.workflowRuns.at(-1)!.state).toBe("CLARIFICATION_REQUIRED");
      expect(changed.clarificationQuestions).toHaveLength(2);
      expect(changed.clarificationQuestions[0]!.status).toBe("Answered");
      expect(changed.clarificationQuestions[1]).toMatchObject({
        status: "Open",
        affectedRequirementId: "REQ-FALLBACK-ARCHIVE",
        rationale: wire.clarificationQuestions[0]!.rationale,
      });
      expect(changed.clarificationAnswers).toEqual(
        answered.clarificationAnswers,
      );
      expect(changed.approvals).toEqual([]);
    },
  );

  it("acknowledges resolved summaries without reopening blockers, adding questions or changing human authority", async () => {
    const { project, wire, recorded } = resolvedIntake();
    expect(recorded).toHaveLength(3);
    const reviewed = await checkIntakeConsistency(
      project,
      new MockModelProvider(() => wire),
    );
    expect(reviewed.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
    expect(reviewed.intakeBlockers).toEqual(project.intakeBlockers);
    expect(reviewed.clarificationQuestions).toEqual(
      project.clarificationQuestions,
    );
    expect(reviewed.clarificationAnswers).toEqual(project.clarificationAnswers);
    expect(reviewed.auditEvents).toEqual(project.auditEvents);
    expect(reviewed.intakeConsistency).toMatchObject({
      contradictions: [],
      questionIds: [],
      reviewedBlockerIds: recorded.map((entry) => entry.blockerId),
      promptVersion: "intake-consistency-v5",
    });
    expect(reviewed.modelUsage).toHaveLength(1);
    expect(reviewed.approvals).toEqual([]);
    expect(reviewed.prd).toBeNull();
  });

  it("keeps a real new Critical conflict open with the exact linked question, owner, context and evidence", async () => {
    const { project, catalogue, wire } = resolvedIntake();
    const proposed = question(
      project.metadata.projectId,
      catalogue.choices[0]!.handle,
    );
    const description =
      "The primary archive and fallback archive currently promise incompatible results.";
    wire.clarificationQuestions = [proposed];
    wire.assessments.push({
      classification: "Active conflict",
      description,
      questionIndex: 0,
    });
    const reviewed = await checkIntakeConsistency(
      project,
      new MockModelProvider(() => wire),
    );
    expect(reviewed.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    const added = reviewed.intakeBlockers.filter(
      (entry) => entry.origin === "Consistency",
    );
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      description,
      targetRole: "Architect",
      status: "Open",
      resolutions: [],
    });
    expect(
      reviewed.clarificationQuestions.find(
        (entry) => entry.questionId === added[0]!.questionId,
      ),
    ).toMatchObject({
      question: proposed.question,
      rationale: proposed.rationale,
      priority: "Critical",
      status: "Open",
      purpose: "Contradiction",
      affectedSection: proposed.affectedSection,
      affectedRequirementId: proposed.affectedRequirementId,
      targetRole: "Architect",
      sourceReferences: [catalogue.choices[0]!.reference],
    });
    expect(reviewed.clarificationQuestions).toHaveLength(
      project.clarificationQuestions.length + 1,
    );
    expect(reviewed.approvals).toEqual([]);
  });

  it("retains an independent question quoting the active description instead of filtering it by text", async () => {
    const { project, catalogue, wire } = resolvedIntake();
    const description =
      "The named archive owners give incompatible current response contracts.";
    const bound = question(
      project.metadata.projectId,
      catalogue.choices[0]!.handle,
      "High",
    );
    wire.clarificationQuestions = [
      bound,
      {
        ...bound,
        questionId: "provider-additional-gap",
        purpose: "Scope",
        question: `Which release users are affected? ${description}`,
        rationale: "This separate scope decision also needs a human answer.",
      },
    ];
    wire.assessments.push({
      classification: "Active conflict",
      description,
      questionIndex: 0,
    });
    const reviewed = await checkIntakeConsistency(
      project,
      new MockModelProvider(() => wire),
    );
    const added = reviewed.clarificationQuestions.filter(
      (entry) =>
        entry.status === "Open" &&
        !project.clarificationQuestions.some(
          (old) => old.questionId === entry.questionId,
        ),
    );
    expect(added).toHaveLength(2);
    expect(added.map((entry) => entry.question)).toEqual(
      wire.clarificationQuestions.map((entry) => entry.question),
    );
    expect(reviewed.intakeConsistency!.questionIds).toEqual(
      expect.arrayContaining(added.map((entry) => entry.questionId)),
    );
    expect(
      reviewed.intakeBlockers.every((entry) => entry.status === "Open"),
    ).toBe(true);
    expect(reviewed.intakeConsistency!.questionIds).toHaveLength(
      added.length + project.intakeBlockers.length,
    );
  });

  it("does not let recorded observations swallow a standalone Critical question", async () => {
    const { project, catalogue, wire } = resolvedIntake();
    wire.clarificationQuestions = [
      question(project.metadata.projectId, catalogue.choices[0]!.handle),
    ];
    const reviewed = await checkIntakeConsistency(
      project,
      new MockModelProvider(() => wire),
    );
    expect(reviewed.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    expect(
      reviewed.intakeBlockers.filter((entry) => entry.origin === "Consistency"),
    ).toHaveLength(1);
    expect(reviewed.clarificationQuestions.at(-1)).toMatchObject({
      question: wire.clarificationQuestions[0]!.question,
      priority: "Critical",
      status: "Open",
    });
  });

  it.each([
    "foreign-project",
    "foreign-run",
    "stale-fingerprint",
    "open",
    "missing-audit",
    "copied-resolution",
  ])("excludes %s decisions from human-resolution choices", (kind) => {
    const { project } = resolvedIntake();
    const blocker = project.intakeBlockers[0]!;
    if (kind === "foreign-project") blocker.projectId = "unrelated-project";
    if (kind === "foreign-run") blocker.runId = "unrelated-run";
    if (kind === "stale-fingerprint")
      blocker.resolutions.at(-1)!.inputFingerprint = "0".repeat(64);
    if (kind === "open") blocker.status = "Open";
    if (kind === "missing-audit")
      project.auditEvents = project.auditEvents.filter(
        (event) => event.metadata.blockerId !== blocker.blockerId,
      );
    if (kind === "copied-resolution")
      blocker.resolutions = structuredClone(
        project.intakeBlockers[1]!.resolutions,
      );
    expect(
      recordedIntakeResolutionCatalogue(project).some(
        (entry) => entry.blockerId === blocker.blockerId,
      ),
    ).toBe(false);
  });

  it("rejects forged and stale resolution catalogues without interpreting model observations as authority", () => {
    const { project, catalogue, wire, recorded } = resolvedIntake();
    const forged = structuredClone(recorded);
    forged[0]!.response = "A different decision that the human did not record.";
    expect(() =>
      decodeIntakeConsistencyReview(project, wire, catalogue, forged),
    ).toThrow("no longer match");
    project.intakeBlockers[0]!.status = "Open";
    expect(() =>
      decodeIntakeConsistencyReview(project, wire, catalogue, recorded),
    ).toThrow("no longer match");
  });

  it.each([
    "unknown-resolution",
    "duplicate-resolution",
    "out-of-range",
    "wrong-purpose",
    "duplicate-conflict",
    "normalized-duplicate-conflict",
    "existing-resolved-identity",
    "cross-map-owner",
    "legacy-free-arrays",
  ])("retains billed rejection for %s private output", async (kind) => {
    const { project, catalogue, wire } = resolvedIntake();
    wire.clarificationQuestions = [
      question(project.metadata.projectId, catalogue.choices[0]!.handle),
    ];
    if (kind === "unknown-resolution")
      wire.assessments = [
        {
          classification: "Recorded resolution",
          resolutionHandle: "rd-unrelated-human",
          observation: "A fabricated recorded human decision.",
        },
      ];
    if (kind === "duplicate-resolution")
      wire.assessments.push(structuredClone(wire.assessments[0]!));
    if (kind === "out-of-range")
      wire.assessments.push({
        classification: "Active conflict",
        description: "The named owners disagree about the current contract.",
        questionIndex: 1,
      });
    if (kind === "wrong-purpose") {
      wire.clarificationQuestions[0]!.purpose = "Scope";
      wire.assessments.push({
        classification: "Active conflict",
        description: "The named owners disagree about the current contract.",
        questionIndex: 0,
      });
    }
    if (kind === "duplicate-conflict")
      wire.assessments.push(
        ...[
          "The archive owners disagree about current results.",
          "The archive owners disagree about retry results.",
        ].map((description) => ({
          classification: "Active conflict" as const,
          description,
          questionIndex: 0,
        })),
      );
    if (kind === "normalized-duplicate-conflict") {
      wire.clarificationQuestions.push({
        ...wire.clarificationQuestions[0]!,
        questionId: "provider-distinct-owner-question",
        affectedRequirementId: "REQ-ARCHIVE-2",
      });
      wire.assessments.push(
        {
          classification: "Active conflict",
          description: "The archive owners disagree about retention policy.",
          questionIndex: 0,
        },
        {
          classification: "Active conflict",
          description: "The ARCHIVE owners  disagree about retention policy.",
          questionIndex: 1,
        },
      );
    }
    if (kind === "existing-resolved-identity")
      wire.assessments.push({
        classification: "Active conflict",
        description: project.intakeBlockers[0]!.description.toUpperCase(),
        questionIndex: 0,
      });
    if (kind === "cross-map-owner") {
      wire.clarificationQuestions[0]!.priority = "High";
      const separate = {
        ...wire.clarificationQuestions[0]!,
        questionId: "provider-separate-critical-decision",
        priority: "Critical" as const,
        purpose: "Source gap" as const,
        affectedRequirementId: "REQ-CRITICAL-2",
        question: "Which source archive should govern the current release?",
        rationale:
          "A separate material archive decision requires its own accountable human owner.",
      };
      wire.clarificationQuestions.push(separate);
      wire.assessments.push({
        classification: "Active conflict",
        description: `${separate.question}\n${separate.rationale}`,
        questionIndex: 0,
      });
    }
    if (kind === "legacy-free-arrays")
      Object.assign(wire, {
        contradictions: [
          "No unresolved direct contradiction remains after the human decision.",
        ],
        criticalBlockers: [],
      });
    let calls = 0;
    try {
      await checkIntakeConsistency(
        project,
        new MockModelProvider(() => {
          calls++;
          return wire;
        }),
      );
      throw new Error("Expected the private output to be rejected.");
    } catch (error) {
      expect(error).toBeInstanceOf(LiveModelCallError);
      expect(error).toMatchObject({
        providerCode: "MALFORMED_OUTPUT",
        usage: { outcome: "Failure" },
        promptRecord: { version: "intake-consistency-v5" },
      });
      expect(String(error)).not.toContain("rd-unrelated-human");
    }
    expect(calls).toBe(1);
    expect(
      project.intakeBlockers.every((entry) => entry.status === "Resolved"),
    ).toBe(true);
    expect(project.approvals).toEqual([]);
  });

  it("defaults legacy canonical acknowledgement metadata safely and never reuses a v2 consistency cache", async () => {
    const { project, wire } = resolvedIntake();
    project.intakeConsistency = IntakeConsistencySchema.parse({
      fingerprint: "0".repeat(64),
      checkedAt: project.metadata.updatedAt,
      mode: "Model",
      promptVersion: "intake-consistency-v2",
      promptChecksum: "1".repeat(64),
      contradictions: [],
      questionIds: [],
    });
    expect(project.intakeConsistency!.reviewedBlockerIds).toEqual([]);
    let calls = 0;
    const reviewed = await checkIntakeConsistency(
      project,
      new MockModelProvider(() => {
        calls++;
        return wire;
      }),
    );
    expect(calls).toBe(1);
    expect(reviewed.intakeConsistency!.promptVersion).toBe(
      "intake-consistency-v5",
    );
  });

  it("invalidates a cached acknowledgement when its matching human audit authority is removed", async () => {
    const { project, wire } = resolvedIntake();
    let calls = 0;
    const provider = new MockModelProvider(() => {
      calls++;
      return wire;
    });
    const reviewed = await checkIntakeConsistency(project, provider);
    await checkIntakeConsistency(reviewed, provider);
    expect(calls).toBe(1);
    const blockerId = reviewed.intakeBlockers[0]!.blockerId;
    reviewed.auditEvents = reviewed.auditEvents.filter(
      (event) => event.metadata.blockerId !== blockerId,
    );
    await expect(
      checkIntakeConsistency(reviewed, provider),
    ).rejects.toMatchObject({
      providerCode: "MALFORMED_OUTPUT",
      usage: { outcome: "Failure" },
    });
    expect(calls).toBe(2);
    expect(reviewed.approvals).toEqual([]);
  });
});
