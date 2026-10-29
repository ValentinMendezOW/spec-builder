import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { MockModelProvider } from "@/lib/ai/mock-model-provider";
import { LiveModelCallError } from "@/lib/ai/workflow-orchestrator";
import { buildAuthoredEvidenceCatalogue } from "@/lib/ai/authored-evidence";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import {
  expandIntakeConsistencyEvidence,
  intakeConsistencyEvidenceSchema,
  intakeConsistencyFixtureWire,
} from "@/lib/ai/intake-consistency-evidence";
import { recordModelFailure } from "@/lib/api/project-service";
import { ReadinessAnalysisSchema } from "@/lib/schemas";
import { validateSourceReference } from "@/lib/validation/deterministic-validator";

function fixture() {
  const project = createDemoStarterProject();
  project.metadata.demoMode = false;
  project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
  const readiness = ReadinessAnalysisSchema.parse({
    ...createDemoProject().readiness!,
    contradictions: [],
    criticalBlockers: [],
    clarificationQuestions: [
      {
        ...createDemoProject().readiness!.clarificationQuestions[0]!,
        questionId: "provider-consistency-question",
        sourceReferences: [],
        status: "Answered",
        stakeholderId: "unknown-model-owner",
      },
    ],
  });
  const catalogue = buildAuthoredEvidenceCatalogue(project);
  const wire = intakeConsistencyFixtureWire(readiness, catalogue);
  wire.clarificationQuestions[0]!.referenceHandles = [
    catalogue.choices[0]!.handle,
  ];
  return { project, catalogue, wire };
}

describe("bounded private consistency evidence selection", () => {
  it("rehydrates exact server passages and metadata and preserves human questions/blockers while forcing status Open", async () => {
    const { project, catalogue, wire } = fixture();
    const blocker = "The accountable owner must confirm a source decision.";
    wire.clarificationQuestions[0]!.purpose = "Contradiction";
    wire.clarificationQuestions[0]!.priority = "Critical";
    wire.assessments = [
      {
        classification: "Active conflict",
        description: blocker,
        questionIndex: 0,
      },
    ];
    const canonical = expandIntakeConsistencyEvidence(project, wire, catalogue);
    expect(canonical.criticalBlockers).toEqual([blocker]);
    expect(canonical.clarificationQuestions[0]).toMatchObject({
      question: wire.clarificationQuestions[0]!.question,
      priority: wire.clarificationQuestions[0]!.priority,
      status: "Open",
      stakeholderId: null,
      sourceReferences: [catalogue.choices[0]!.reference],
    });
    expect("referenceHandles" in canonical.clarificationQuestions[0]!).toBe(
      false,
    );
    const before = JSON.stringify(project);
    const reviewed = await checkIntakeConsistency(
      project,
      new MockModelProvider(() => wire),
    );
    expect(reviewed.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    expect(reviewed.intakeBlockers[0]!.status).toBe("Open");
    expect(reviewed.clarificationAnswers).toEqual([]);
    expect(reviewed.approvals).toEqual([]);
    expect(reviewed.modelUsage).toHaveLength(1);
    expect(reviewed.intakeConsistency!.promptVersion).toBe(
      "intake-consistency-v4",
    );
    expect(JSON.stringify(reviewed.clarificationQuestions)).not.toContain(
      "referenceHandles",
    );
    for (const reference of reviewed.clarificationQuestions.flatMap(
      (question) => question.sourceReferences,
    ))
      expect(validateSourceReference(reviewed, reference)).toEqual([]);
    expect(JSON.stringify(project)).toBe(before);
  });

  it("allows uncited material decisions while retaining their question, priority and blocker", () => {
    const { project, catalogue, wire } = fixture();
    const blocker =
      "A human business decision needs explicit owner confirmation.";
    wire.clarificationQuestions[0]!.purpose = "Contradiction";
    wire.clarificationQuestions[0]!.priority = "Critical";
    wire.assessments = [
      {
        classification: "Active conflict",
        description: blocker,
        questionIndex: 0,
      },
    ];
    wire.clarificationQuestions[0]!.referenceHandles = [];
    const canonical = expandIntakeConsistencyEvidence(project, wire, catalogue);
    expect(canonical.criticalBlockers).toEqual([blocker]);
    expect(canonical.clarificationQuestions[0]!.sourceReferences).toEqual([]);
    expect(canonical.clarificationQuestions[0]!.question).toBe(
      wire.clarificationQuestions[0]!.question,
    );
    expect(canonical.clarificationQuestions[0]!.priority).toBe(
      wire.clarificationQuestions[0]!.priority,
    );
  });

  it("rejects free citation fields, provider human statuses, unknown/duplicate handles, duplicate question IDs, and stale catalogues", () => {
    const { project, catalogue, wire } = fixture();
    const schema = intakeConsistencyEvidenceSchema(catalogue);
    for (const extra of [
      { sourceReferences: [catalogue.choices[0]!.reference] },
      { status: "Answered" },
      { approval: { actorType: "Model" } },
    ]) {
      const raw = structuredClone(wire);
      Object.assign(raw.clarificationQuestions[0]!, extra);
      expect(schema.safeParse(raw).success).toBe(false);
    }
    const unknown = structuredClone(wire);
    unknown.clarificationQuestions[0]!.referenceHandles = [
      "ev-invented-policy-passage",
    ];
    expect(() =>
      expandIntakeConsistencyEvidence(project, unknown, catalogue),
    ).toThrow();
    const duplicate = structuredClone(wire);
    duplicate.clarificationQuestions[0]!.referenceHandles.push(
      duplicate.clarificationQuestions[0]!.referenceHandles[0]!,
    );
    expect(() =>
      expandIntakeConsistencyEvidence(project, duplicate, catalogue),
    ).toThrow("unique");
    const duplicateId = structuredClone(wire);
    duplicateId.clarificationQuestions.push(
      structuredClone(duplicateId.clarificationQuestions[0]!),
    );
    expect(() =>
      expandIntakeConsistencyEvidence(project, duplicateId, catalogue),
    ).toThrow("identifiers must be unique");
    const stale = structuredClone(project);
    stale.sources[0]!.chunks[0]!.text += " Changed source policy.";
    expect(() =>
      expandIntakeConsistencyEvidence(stale, wire, catalogue),
    ).toThrow("no longer matches");
    const forged = structuredClone(catalogue);
    forged.choices[0]!.reference.shortEvidenceSnippet =
      "A plausible fabricated policy quotation.";
    expect(() =>
      expandIntakeConsistencyEvidence(project, wire, forged),
    ).toThrow("no longer matches");
    expect(() =>
      expandIntakeConsistencyEvidence(project, wire, {
        ...catalogue,
        projectId: "another-project",
      }),
    ).toThrow("no longer matches");
  });

  it.each(["unknown", "duplicate"] as const)(
    "retains billed rejection and exact prompt provenance after %s evidence selections without source text in operational audit",
    async (kind) => {
      const { project, wire } = fixture();
      wire.clarificationQuestions[0]!.referenceHandles =
        kind === "unknown"
          ? ["ev-fabricated-secret-policy"]
          : [
              wire.clarificationQuestions[0]!.referenceHandles[0]!,
              wire.clarificationQuestions[0]!.referenceHandles[0]!,
            ];
      let calls = 0;
      const provider = new MockModelProvider(() => {
        calls += 1;
        return wire;
      });
      let failure: LiveModelCallError | undefined;
      try {
        await checkIntakeConsistency(project, provider);
      } catch (error) {
        if (error instanceof LiveModelCallError) failure = error;
        else throw error;
      }
      expect(failure).toMatchObject({
        providerCode: "MALFORMED_OUTPUT",
        usage: { outcome: "Failure" },
        promptRecord: { version: "intake-consistency-v4" },
      });
      expect(calls).toBe(1);
      recordModelFailure(project, failure!, "corr-rejected-consistency");
      expect(project.modelUsage).toHaveLength(1);
      expect(project.modelUsage[0]!.outcome).toBe("Failure");
      expect(project.promptVersions.at(-1)!.checksum).toBe(
        failure!.promptRecord!.checksum,
      );
      expect(project.auditEvents.at(-1)).toMatchObject({
        modelCallId: failure!.usage.callId,
        correlationId: "corr-rejected-consistency",
        metadata: { providerErrorCode: "MALFORMED_OUTPUT" },
      });
      expect(JSON.stringify(project.auditEvents)).not.toContain(
        "ev-fabricated-secret-policy",
      );
      expect(JSON.stringify(project.auditEvents)).not.toContain(
        project.sources[0]!.chunks[0]!.text,
      );
      expect(project.clarificationQuestions).toEqual([]);
      expect(project.approvals).toEqual([]);
    },
  );

  it("fails oversized source/enum scope before any provider call instead of clipping available evidence", async () => {
    const { project, catalogue } = fixture();
    const oversized = {
      ...catalogue,
      choices: Array.from({ length: 1_000 }, (_, index) => ({
        handle: `ev-${String(index).padStart(24, "0")}`,
        reference: catalogue.choices[0]!.reference,
      })),
    };
    expect(() => intakeConsistencyEvidenceSchema(oversized)).toThrow(
      /schema limit|schema_limit|structured authoring schema limit/,
    );
    project.sources[0]!.chunks[0]!.text = Array.from(
      { length: 1_200 },
      (_, index) =>
        `Synthetic distinct policy clause ${index}: ${"x".repeat(230)}`,
    ).join("\n");
    let calls = 0;
    await expect(
      checkIntakeConsistency(
        project,
        new MockModelProvider(() => {
          calls += 1;
          return {};
        }),
      ),
    ).rejects.toMatchObject({ code: "MODEL_INPUT_TOO_LARGE" });
    expect(calls).toBe(0);
    expect(project.modelUsage).toEqual([]);
  });
});
