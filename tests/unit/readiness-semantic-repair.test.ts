import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { zodTextFormat } from "openai/helpers/zod";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import {
  LiveModelCallError,
  MockModelProvider,
  runLiveModelAction,
} from "@/lib/ai";
import { recordModelFailure } from "@/lib/api/project-service";
import {
  applyReadinessMetadataRepair,
  exactReadinessReferenceCatalogue,
  readinessRepairSchema,
  isExactReadinessReference,
} from "@/lib/ai/readiness-semantics";
import { readWorkspaceAsset } from "@/lib/ai/workspace-assets";
import { CanonicalProjectSchema, type SourceReference } from "@/lib/schemas";
import { syntheticSmokeProject } from "@/scripts/smoke-live-workflow";
import { stakeholderChecklist } from "@/lib/workflow/intake-discovery";

function scenario() {
  const project = createDemoStarterProject();
  project.metadata.demoMode = false;
  project.promptVersions = [];
  const valid = exactReadinessReferenceCatalogue(project)[0]!;
  const invalid = {
    ...valid,
    shortEvidenceSnippet:
      "A paraphrased invented quotation must never count as source evidence.",
  };
  const readiness = structuredClone(createDemoProject().readiness!);
  readiness.projectId = project.metadata.projectId;
  readiness.criticalBlockers = [
    "The accountable owner must resolve the retention decision.",
  ];
  readiness.clarificationQuestions = [
    {
      ...readiness.clarificationQuestions[0]!,
      questionId: "cq-literal-retention",
      projectId: project.metadata.projectId,
      priority: "Critical",
      purpose: "Contradiction",
      status: "Answered",
      stakeholderId: "unknown-contributor",
      sourceReferences: [valid, invalid],
    },
  ];
  const correction = (references: SourceReference[] = [valid]) => ({
    corrections: [
      {
        questionIndex: 0,
        questionId: readiness.clarificationQuestions[0]!.questionId,
        stakeholderId: null,
        sourceReferences: references,
      },
    ],
  });
  return { project, readiness, valid, invalid, correction };
}

describe("one bounded readiness metadata repair", () => {
  it("repairs exact citation metadata while retaining all questions, blockers, source bytes and provenance", async () => {
    const { project, readiness, valid, correction } = scenario();
    const originalSources = structuredClone(project.sources);
    let calls = 0;
    const result = await runLiveModelAction(
      project,
      "analyze-readiness",
      new MockModelProvider((request) => {
        calls++;
        if (calls === 1) return readiness;
        expect(request.schemaName).toBe("readiness_semantic_repair");
        expect(request.promptVersion).toBe("readiness-semantic-repair-v1");
        const input = JSON.parse(request.input);
        expect(input.exactReferenceCatalogue).toContainEqual(valid);
        expect(input.semanticIssueCounts).toMatchObject({
          invalidReferences: 1,
          unknownStakeholders: 1,
        });
        expect(input.rejectedReadiness.criticalBlockers).toEqual(
          readiness.criticalBlockers,
        );
        expect(
          JSON.stringify(
            zodTextFormat(request.schema, request.schemaName).schema,
          ),
        ).toContain(valid.documentId);
        return correction();
      }),
      { correlationId: "corr-readiness-repair" },
    );
    expect(calls).toBe(2);
    expect(result.sources).toEqual(originalSources);
    expect(project.readiness).toBeNull();
    expect(result.readiness?.criticalBlockers).toEqual(
      readiness.criticalBlockers,
    );
    expect(result.readiness?.contradictions).toEqual(readiness.contradictions);
    expect(
      result.clarificationQuestions.find(
        (question) => question.questionId === "cq-literal-retention",
      ),
    ).toMatchObject({
      ...readiness.clarificationQuestions[0]!,
      status: "Open",
      stakeholderId: null,
      sourceReferences: [valid],
    });
    expect(result.workflowRuns.at(-1)?.state).toBe("BLOCKED");
    expect(result.modelUsage.map((usage) => usage.outcome)).toEqual([
      "Failure",
      "Success",
    ]);
    expect(result.modelUsage.map((usage) => usage.promptVersion)).toEqual([
      "readiness-v4",
      "readiness-semantic-repair-v1",
    ]);
    expect(result.promptVersions).toHaveLength(2);
    for (const prompt of result.promptVersions)
      expect(prompt.checksum).toBe(
        createHash("sha256")
          .update(await readWorkspaceAsset(prompt.path))
          .digest("hex"),
      );
    expect(
      result.auditEvents.find((event) =>
        event.reason.includes("bounded semantic repair"),
      ),
    ).toMatchObject({
      modelCallId: result.modelUsage[0]!.callId,
      correlationId: "corr-readiness-repair",
      metadata: { providerErrorCode: "MALFORMED_OUTPUT", invalidReferences: 1 },
    });
    expect(result.approvals).toEqual([]);
    expect(result.prd).toBeNull();
    expect(CanonicalProjectSchema.safeParse(result).success).toBe(true);
  });

  it("rejects a second nonliteral citation and retains both billed calls and exact prompt hashes on failure", async () => {
    const { project, readiness, valid, invalid, correction } = scenario();
    let calls = 0;
    const provider = new MockModelProvider(() =>
      ++calls === 1 ? readiness : correction([valid, invalid]),
    );
    try {
      await runLiveModelAction(project, "analyze-readiness", provider);
      throw new Error("Invalid evidence was accepted");
    } catch (error) {
      expect(error).toBeInstanceOf(LiveModelCallError);
      expect(error).toMatchObject({
        providerCode: "MALFORMED_OUTPUT",
        usage: { outcome: "Failure" },
      });
      expect((error as LiveModelCallError).rejectedCalls).toHaveLength(1);
      recordModelFailure(
        project,
        error as LiveModelCallError,
        "corr-final-repair-rejected",
      );
      // Persisting the same failure twice cannot duplicate costs or provenance events.
      recordModelFailure(
        project,
        error as LiveModelCallError,
        "corr-final-repair-rejected",
      );
    }
    expect(calls).toBe(2);
    expect(project.modelUsage).toHaveLength(2);
    expect(
      project.modelUsage.every((usage) => usage.outcome === "Failure"),
    ).toBe(true);
    expect(project.promptVersions).toHaveLength(2);
    expect(
      project.auditEvents.filter(
        (event) => event.correlationId === "corr-final-repair-rejected",
      ),
    ).toHaveLength(2);
    expect(JSON.stringify(project.auditEvents)).not.toContain(
      invalid.shortEvidenceSnippet,
    );
    expect(project.readiness).toBeNull();
    expect(project.workflowRuns.at(-1)?.state).toBe("SOURCES_INGESTED");
    expect(project.prd).toBeNull();
    expect(project.approvals).toEqual([]);
    expect(CanonicalProjectSchema.safeParse(project).success).toBe(true);
  });

  it.each([
    "omit-question",
    "discard-valid-citation",
    "duplicate-index",
    "rewrite-content",
    "wrong-document",
  ])(
    "rejects a repair that would lose consultation or evidence: %s",
    async (failure) => {
      const { project, readiness, valid, correction } = scenario();
      let calls = 0;
      const provider = new MockModelProvider(() => {
        if (++calls === 1) return readiness;
        const result = correction();
        if (failure === "omit-question") return { corrections: [] };
        if (failure === "discard-valid-citation")
          result.corrections[0]!.sourceReferences = [];
        if (failure === "duplicate-index")
          result.corrections.push({ ...result.corrections[0]! });
        if (failure === "rewrite-content")
          return { ...result, criticalBlockers: [] };
        if (failure === "wrong-document")
          result.corrections[0]!.sourceReferences = [
            { ...valid, documentId: "invented-document" },
          ];
        return result;
      });
      await expect(
        runLiveModelAction(project, "analyze-readiness", provider),
      ).rejects.toMatchObject({ providerCode: "MALFORMED_OUTPUT" });
      expect(calls).toBe(2);
      expect(project.readiness).toBeNull();
    },
  );

  it("allows only unsupported references to be removed and still leaves the exact human question Open", () => {
    const { project, readiness, valid, correction } = scenario();
    const repaired = applyReadinessMetadataRepair(
      project,
      readiness,
      correction([valid]),
    );
    expect(repaired.clarificationQuestions[0]?.question).toBe(
      readiness.clarificationQuestions[0]?.question,
    );
    expect(repaired.criticalBlockers).toEqual(readiness.criticalBlockers);
    expect(repaired.clarificationQuestions[0]?.sourceReferences).toEqual([
      valid,
    ]);
    expect(readiness.clarificationQuestions[0]?.sourceReferences).toHaveLength(
      2,
    );
  });

  it("does not truncate an oversized Critical consultation to make repair pass", async () => {
    const { project, readiness, correction } = scenario();
    readiness.clarificationQuestions = Array.from(
      { length: 13 },
      (_, index) => ({
        ...readiness.clarificationQuestions[0]!,
        questionId: `cq-critical-${index}`,
      }),
    );
    let calls = 0;
    await expect(
      runLiveModelAction(
        project,
        "analyze-readiness",
        new MockModelProvider(() => {
          if (++calls === 1) return readiness;
          return {
            corrections: Array.from({ length: 12 }, (_, questionIndex) => ({
              ...correction().corrections[0]!,
              questionIndex,
              questionId: `cq-critical-${questionIndex}`,
            })),
          };
        }),
      ),
    ).rejects.toMatchObject({ providerCode: "MALFORMED_OUTPUT" });
    expect(calls).toBe(1);
    expect(project.readiness).toBeNull();
  });

  it("constrains repair IDs to the actual catalogue before exact document/chunk pairing validation", () => {
    const { project, valid, correction } = scenario();
    expect(readinessRepairSchema(project).safeParse(correction()).success).toBe(
      true,
    );
    expect(
      readinessRepairSchema(project).safeParse(
        correction([{ ...valid, documentId: "truncated-id" }]),
      ).success,
    ).toBe(false);
  });

  it("requires literal quantities and exact heading/page metadata rather than normalized lookalikes", () => {
    const project = syntheticSmokeProject();
    const reference = {
      ...exactReadinessReferenceCatalogue(project)[5]!,
      shortEvidenceSnippet: "P95 at or below 1.5 seconds",
    };
    expect(isExactReadinessReference(project, reference)).toBe(true);
    expect(
      isExactReadinessReference(project, {
        ...reference,
        shortEvidenceSnippet: "P95 at or below 1-5 seconds",
      }),
    ).toBe(false);
    expect(
      isExactReadinessReference(project, {
        ...reference,
        sectionHeading: "Invented policy section",
      }),
    ).toBe(false);
    expect(
      isExactReadinessReference(project, { ...reference, pageNumber: 1 }),
    ).toBe(false);
  });

  it("preserves unique question IDs and known stakeholder attribution despite unrelated citation repair", () => {
    const { project, readiness, correction } = scenario();
    project.stakeholderInputs = stakeholderChecklist(project);
    readiness.clarificationQuestions[0]!.stakeholderId =
      project.stakeholderInputs[0]!.stakeholderId;
    const changedId = correction();
    changedId.corrections[0]!.questionId = "cq-renamed-by-model";
    expect(() =>
      applyReadinessMetadataRepair(project, readiness, changedId),
    ).toThrow("unique clarification ID");
    const changedOwner = correction();
    expect(() =>
      applyReadinessMetadataRepair(project, readiness, changedOwner),
    ).toThrow("existing stakeholder assignment");
  });

  it("corrects a mistyped source identifier instead of dropping evidence that has literal source support", () => {
    const { project, readiness, valid, correction } = scenario();
    readiness.clarificationQuestions[0]!.sourceReferences = [
      { ...valid, documentId: "truncated-document-id" },
    ];
    expect(() =>
      applyReadinessMetadataRepair(project, readiness, correction([])),
    ).toThrow("Supported evidence");
    const fixed = applyReadinessMetadataRepair(
      project,
      readiness,
      correction([valid]),
    );
    expect(fixed.clarificationQuestions[0]!.sourceReferences).toEqual([valid]);
    expect(() =>
      applyReadinessMetadataRepair(
        project,
        readiness,
        correction([
          {
            ...valid,
            shortEvidenceSnippet: valid.shortEvidenceSnippet.slice(0, 20),
          },
        ]),
      ),
    ).toThrow("Supported evidence");
  });

  it("records semantic rejection separately from a following provider timeout", async () => {
    const { project, readiness } = scenario();
    let calls = 0;
    const mock = new MockModelProvider(() => readiness);
    const provider = {
      name: "bounded timeout fixture",
      async generate<T>(
        request: import("@/lib/ai").ModelRequest<T>,
      ): Promise<import("@/lib/ai").ModelCallResult<T>> {
        const result = await mock.generate(request);
        if (++calls === 1) return result;
        return {
          ok: false,
          error: {
            code: "TIMEOUT",
            message: "The bounded fixture timed out.",
            retryable: true,
          },
          usage: { ...result.usage, outcome: "Failure" },
        };
      },
    };
    try {
      await runLiveModelAction(project, "analyze-readiness", provider);
      throw new Error("Timeout was accepted");
    } catch (error) {
      expect(error).toMatchObject({ providerCode: "TIMEOUT" });
      recordModelFailure(
        project,
        error as LiveModelCallError,
        "corr-semantic-then-timeout",
      );
    }
    const events = project.auditEvents.filter(
      (event) => event.correlationId === "corr-semantic-then-timeout",
    );
    expect(events.map((event) => event.metadata.providerErrorCode)).toEqual([
      "MALFORMED_OUTPUT",
      "TIMEOUT",
    ]);
    expect(project.modelUsage).toHaveLength(2);
    expect(calls).toBe(2);
  });

  it("repairs duplicate question IDs while preserving both original questions and their priorities", () => {
    const { project, readiness, valid, correction } = scenario();
    const first = readiness.clarificationQuestions[0]!;
    readiness.clarificationQuestions.push({
      ...first,
      question: "Which accountable source governs the conflicting policy?",
    });
    const repairs = correction();
    repairs.corrections.push({
      questionIndex: 1,
      questionId: "cq-distinct-conflict",
      stakeholderId: null,
      sourceReferences: [valid],
    });
    const repaired = applyReadinessMetadataRepair(project, readiness, repairs);
    expect(
      repaired.clarificationQuestions.map((question) => question.question),
    ).toEqual(
      readiness.clarificationQuestions.map((question) => question.question),
    );
    expect(
      repaired.clarificationQuestions.map((question) => question.priority),
    ).toEqual(["Critical", "Critical"]);
    expect(
      new Set(
        repaired.clarificationQuestions.map((question) => question.questionId),
      ).size,
    ).toBe(2);
  });
});
