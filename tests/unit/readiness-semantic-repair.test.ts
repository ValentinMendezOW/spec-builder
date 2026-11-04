import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { structuredOutputFormat } from "@/lib/ai/structured-output-format";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import {
  LiveModelCallError,
  MockModelProvider,
  runLiveModelAction,
  type ModelProvider,
} from "@/lib/ai";
import { recordModelFailure } from "@/lib/api/project-service";
import {
  applyReadinessMetadataRepair,
  buildReadinessEvidenceCatalogue,
  exactReadinessReferenceCatalogue,
  isExactReadinessReference,
  MAX_READINESS_EVIDENCE_CHOICES,
  readinessRepairSchema,
  requiredReadinessQuotationChoices,
} from "@/lib/ai/readiness-semantics";
import { readWorkspaceAsset } from "@/lib/ai/workspace-assets";
import { CanonicalProjectSchema } from "@/lib/schemas";
import { syntheticSmokeProject } from "@/scripts/smoke-live-workflow";
import { stakeholderChecklist } from "@/lib/workflow/intake-discovery";

function scenario() {
  const project = createDemoStarterProject();
  project.metadata.demoMode = false;
  project.promptVersions = [];
  project.stakeholderInputs = stakeholderChecklist(project);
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
  const correction = (referenceHandles: string[] = []) => ({
    corrections: [{ questionIndex: 0, referenceHandles }],
  });
  return { project, readiness, valid, invalid, correction };
}

describe("one bounded readiness evidence-handle repair", () => {
  it("expands only server evidence and mechanically preserves every question, blocker, valid citation and source byte", async () => {
    const { project, readiness, valid, correction } = scenario();
    const sources = structuredClone(project.sources);
    let calls = 0;
    const result = await runLiveModelAction(
      project,
      "analyze-readiness",
      new MockModelProvider((request) => {
        if (++calls === 1) return readiness;
        expect(request.schemaName).toBe("readiness_evidence_repair_v2");
        expect(request.promptVersion).toBe("readiness-semantic-repair-v3");
        const input = JSON.parse(request.input);
        expect(
          input.evidenceCatalogue.some(
            (choice: { reference: unknown }) =>
              JSON.stringify(choice.reference) === JSON.stringify(valid),
          ),
        ).toBe(true);
        expect(input.semanticIssueCounts).toMatchObject({
          invalidReferences: 1,
          unknownStakeholders: 1,
        });
        const schema = JSON.stringify(
          structuredOutputFormat(request.schema, request.schemaName).schema,
        );
        expect(schema).toContain("evidence-");
        expect(schema).not.toContain("documentId");
        expect(schema).not.toContain("shortEvidenceSnippet");
        // Even omission of a valid original reference cannot erase it.
        return correction();
      }),
      { correlationId: "corr-readiness-repair" },
    );
    expect(calls).toBe(2);
    expect(result.sources).toEqual(sources);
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
      "readiness-v6",
      "readiness-semantic-repair-v3",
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

  it("rejects an unknown handle after exactly one repair and retains both billed calls and prompt hashes", async () => {
    const { project, readiness, invalid, correction } = scenario();
    let calls = 0;
    try {
      await runLiveModelAction(
        project,
        "analyze-readiness",
        new MockModelProvider(() =>
          ++calls === 1 ? readiness : correction(["evidence-fabricated"]),
        ),
      );
      throw new Error("Unknown evidence was accepted");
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
    "missing-row",
    "duplicate-index",
    "out-of-range-index",
    "duplicate-handle",
    "raw-citation",
    "rewrite-blockers",
    "rename-question",
    "reassign-owner",
  ])("rejects malicious or incomplete repair output: %s", async (failure) => {
    const { project, readiness, valid, correction } = scenario();
    const catalogue = buildReadinessEvidenceCatalogue(project, readiness);
    let calls = 0;
    await expect(
      runLiveModelAction(
        project,
        "analyze-readiness",
        new MockModelProvider(() => {
          if (++calls === 1) return readiness;
          const result = correction();
          if (failure === "missing-row") return { corrections: [] };
          if (failure === "duplicate-index")
            result.corrections.push({ ...result.corrections[0]! });
          if (failure === "out-of-range-index")
            result.corrections[0]!.questionIndex = 11;
          if (failure === "duplicate-handle")
            result.corrections[0]!.referenceHandles = [
              catalogue[0]!.handle,
              catalogue[0]!.handle,
            ];
          if (failure === "raw-citation")
            return {
              corrections: [
                {
                  ...result.corrections[0]!,
                  sourceReferences: [
                    { ...valid, shortEvidenceSnippet: "invented quotation" },
                  ],
                },
              ],
            };
          if (failure === "rewrite-blockers")
            return { ...result, criticalBlockers: [] };
          if (failure === "rename-question")
            return {
              corrections: [
                {
                  ...result.corrections[0]!,
                  questionId: "cq-malicious-rename",
                },
              ],
            };
          if (failure === "reassign-owner")
            return {
              corrections: [{ ...result.corrections[0]!, stakeholderId: null }],
            };
          return result;
        }),
      ),
    ).rejects.toMatchObject({ providerCode: "MALFORMED_OUTPUT" });
    expect(calls).toBe(2);
    expect(project.readiness).toBeNull();
  });

  it("retains unique question IDs and known owners when the model selects no new evidence", () => {
    const { project, readiness, valid, correction } = scenario();
    readiness.clarificationQuestions[0]!.stakeholderId =
      project.stakeholderInputs[0]!.stakeholderId;
    const repaired = applyReadinessMetadataRepair(
      project,
      readiness,
      correction(),
    );
    expect(repaired.clarificationQuestions[0]).toMatchObject({
      questionId: "cq-literal-retention",
      stakeholderId: project.stakeholderInputs[0]!.stakeholderId,
      sourceReferences: [valid],
    });
    expect(repaired.criticalBlockers).toEqual(readiness.criticalBlockers);
    expect(repaired.clarificationQuestions[0]!.question).toBe(
      readiness.clarificationQuestions[0]!.question,
    );
  });

  it("includes and requires the exact supported original quotation even beyond a chunk's first500 characters", () => {
    const project = syntheticSmokeProject();
    const readiness = structuredClone(createDemoProject().readiness!);
    const reference = {
      ...exactReadinessReferenceCatalogue(project)[0]!,
      documentId: "truncated-id",
      shortEvidenceSnippet:
        "Human document approval is excluded from smoke execution only; real export retains the application's human approval gate.",
    };
    readiness.clarificationQuestions = [
      {
        ...readiness.clarificationQuestions[0]!,
        stakeholderId: null,
        sourceReferences: [reference],
      },
    ];
    const catalogue = buildReadinessEvidenceCatalogue(project, readiness);
    const required = requiredReadinessQuotationChoices(
      project,
      readiness.clarificationQuestions[0]!,
      catalogue,
    );
    expect(required).toHaveLength(1);
    expect(required[0]!.shortEvidenceSnippet).toBe(
      reference.shortEvidenceSnippet,
    );
    expect(() =>
      applyReadinessMetadataRepair(project, readiness, {
        corrections: [{ questionIndex: 0, referenceHandles: [] }],
      }),
    ).toThrow("Supported evidence");
    const repaired = applyReadinessMetadataRepair(project, readiness, {
      corrections: [
        {
          questionIndex: 0,
          referenceHandles: [required[0]!.referenceHandles[0]!],
        },
      ],
    });
    expect(repaired.clarificationQuestions[0]!.sourceReferences).toEqual([
      { ...reference, documentId: project.sources[0]!.documentId },
    ]);
  });

  it("cannot substitute unrelated same-chunk evidence for a supported quotation", () => {
    const { project, readiness, valid, correction } = scenario();
    readiness.clarificationQuestions[0]!.sourceReferences = [
      {
        ...valid,
        documentId: "truncated-id",
        shortEvidenceSnippet: valid.shortEvidenceSnippet.slice(0, 20),
      },
    ];
    const catalogue = buildReadinessEvidenceCatalogue(project, readiness);
    const unrelated = catalogue.find(
      (choice) =>
        choice.reference.shortEvidenceSnippet === valid.shortEvidenceSnippet,
    )!;
    expect(() =>
      applyReadinessMetadataRepair(
        project,
        readiness,
        correction([unrelated.handle]),
      ),
    ).toThrow("Supported evidence");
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

  it("rejects stale, tampered or foreign evidence catalogues even when a handle name matches", () => {
    const { project, readiness, correction } = scenario();
    const catalogue = buildReadinessEvidenceCatalogue(project, readiness);
    const selected = correction([catalogue[0]!.handle]);
    const tampered = structuredClone(catalogue);
    tampered[0]!.reference.shortEvidenceSnippet = "invented quote";
    expect(() =>
      applyReadinessMetadataRepair(project, readiness, selected, tampered),
    ).toThrow("selected-source scope");
    const changed = structuredClone(project);
    changed.sources[0]!.included = false;
    expect(() =>
      applyReadinessMetadataRepair(changed, readiness, selected, catalogue),
    ).toThrow("selected-source scope");
    const foreign = syntheticSmokeProject();
    expect(() =>
      applyReadinessMetadataRepair(
        project,
        readiness,
        selected,
        buildReadinessEvidenceCatalogue(foreign, readiness),
      ),
    ).toThrow("selected-source scope");
  });

  it("repairs duplicate IDs deterministically while preserving both questions and priorities", () => {
    const { project, readiness, correction } = scenario();
    readiness.clarificationQuestions.push({
      ...readiness.clarificationQuestions[0]!,
      question: "Which accountable source governs the conflicting policy?",
    });
    const repairs = correction();
    repairs.corrections.push({ questionIndex: 1, referenceHandles: [] });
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
    expect(applyReadinessMetadataRepair(project, readiness, repairs)).toEqual(
      repaired,
    );
  });

  it("does not truncate an oversized Critical consultation or spend a futile repair call", async () => {
    const { project, readiness } = scenario();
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
          calls++;
          return readiness;
        }),
      ),
    ).rejects.toMatchObject({ providerCode: "MALFORMED_OUTPUT" });
    expect(calls).toBe(1);
    expect(project.readiness).toBeNull();
  });

  it("enforces catalogue, row and selection limits without truncation or fabricated choices", () => {
    const { project, readiness, correction } = scenario();
    const catalogue = buildReadinessEvidenceCatalogue(project, readiness);
    expect(
      readinessRepairSchema(catalogue).safeParse(correction(["unknown-handle"]))
        .success,
    ).toBe(false);
    expect(
      readinessRepairSchema(catalogue).safeParse(
        correction(Array(13).fill(catalogue[0]!.handle)),
      ).success,
    ).toBe(false);
    expect(
      readinessRepairSchema(catalogue).safeParse({
        corrections: Array(13).fill(correction().corrections[0]),
      }).success,
    ).toBe(false);
    const source = project.sources[0]!;
    source.chunks = Array.from(
      { length: MAX_READINESS_EVIDENCE_CHOICES + 1 },
      (_, index) => ({
        ...source.chunks[0]!,
        chunkId: `limit-chunk-${index}`,
        ordinal: index,
      }),
    );
    expect(() => buildReadinessEvidenceCatalogue(project, readiness)).toThrow(
      "bounded repair catalogue",
    );
  });

  it("deduplicates citation values independent of property order at the exact catalogue limit", () => {
    const { project, readiness, valid } = scenario();
    const source = project.sources[0]!;
    project.sources = [source];
    source.chunks = Array.from(
      { length: MAX_READINESS_EVIDENCE_CHOICES },
      (_, index) => ({
        ...source.chunks[0]!,
        chunkId: `limit-chunk-${index}`,
        ordinal: index,
      }),
    );
    readiness.clarificationQuestions[0]!.sourceReferences = [
      {
        sourceAuthority: valid.sourceAuthority,
        shortEvidenceSnippet: valid.shortEvidenceSnippet,
        sectionHeading: valid.sectionHeading,
        pageNumber: valid.pageNumber,
        chunkId: source.chunks[0]!.chunkId,
        documentId: source.documentId,
      },
    ];
    const catalogue = buildReadinessEvidenceCatalogue(project, readiness);
    expect(catalogue).toHaveLength(MAX_READINESS_EVIDENCE_CHOICES);
    const repaired = applyReadinessMetadataRepair(project, readiness, {
      corrections: [
        { questionIndex: 0, referenceHandles: [catalogue[0]!.handle] },
      ],
    });
    expect(repaired.clarificationQuestions[0]!.sourceReferences).toHaveLength(
      1,
    );
  });

  it("records semantic rejection separately from a following provider timeout", async () => {
    const { project, readiness } = scenario();
    let calls = 0;
    const mock = new MockModelProvider(() => readiness);
    const provider: ModelProvider = {
      name: "bounded timeout fixture",
      async generate(request) {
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
    expect(
      project.auditEvents
        .filter((event) => event.correlationId === "corr-semantic-then-timeout")
        .map((event) => event.metadata.providerErrorCode),
    ).toEqual(["MALFORMED_OUTPUT", "TIMEOUT"]);
    expect(project.modelUsage).toHaveLength(2);
    expect(calls).toBe(2);
  });
});
