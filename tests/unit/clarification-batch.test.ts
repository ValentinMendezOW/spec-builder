import { describe, expect, it } from "vitest";
import { syntheticSmokeProject } from "@/scripts/smoke-live-workflow";
import { createDemoProject } from "@/fixtures/demo-project";
import { MockModelProvider } from "@/lib/ai";
import { suggestClarificationBatch } from "@/lib/ai/clarification-batch";
import { suggestClarificationAnswer } from "@/lib/ai/clarification-suggestion";
import { structuredOutputFormat } from "@/lib/ai/structured-output-format";
import {
  applyClarificationBatch,
  clarificationBatchFingerprint,
} from "@/lib/workflow/clarification-batch";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import {
  hasOpenQuestionsBlockingDraft,
  refreshIntakeBlockers,
} from "@/lib/workflow/intake-blockers";
import {
  ClarificationBatchApplySchema,
  ClarificationBatchRequestSchema,
} from "@/lib/schemas";

function scenario(count = 3) {
  const project = syntheticSmokeProject();
  project.workflowRuns.at(-1)!.state = "CLARIFICATION_REQUIRED";
  const template = createDemoProject().clarificationQuestions[0]!;
  project.clarificationQuestions = Array.from(
    { length: count },
    (_, index) => ({
      ...template,
      questionId: `batch-question-${index}`,
      projectId: project.metadata.projectId,
      question: `Which recorded scope applies to condition ${index}?`,
      purpose: "Source gap" as const,
      status: "Open" as const,
      stakeholderId: null,
      sourceReferences: [],
    }),
  );
  project.clarificationAnswers = [];
  project.intakeBlockers = [];
  project.readiness = null;
  return project;
}

function reviewedBatch(project: ReturnType<typeof scenario>) {
  return {
    inputFingerprint: clarificationBatchFingerprint(project),
    answers: project.clarificationQuestions.map((question) => ({
      questionId: question.questionId,
      response:
        "The accountable owner confirms the stated scope after reviewing its evidence.",
      disposition: "Answered" as const,
      confirmed: true as const,
    })),
    actorId: "reviewer-ana",
    actorDisplayName: "Ana, Product Owner",
  };
}

describe("batch intake assistance and human decisions", () => {
  it("drafts thirty answers in one bounded call with exact evidence and no human mutation", async () => {
    const project = scenario(30);
    const before = structuredClone(project);
    let calls = 0;
    const result = await suggestClarificationBatch(
      project,
      {
        questionIds: project.clarificationQuestions.map(
          (question) => question.questionId,
        ),
        outputLanguage: "Spanish",
      },
      new MockModelProvider((request) => {
        calls++;
        expect(request.schemaName).toBe("clarification_batch_suggestions_v1");
        expect(request.maxOutputTokens).toBe(18_000);
        const input = JSON.parse(request.input);
        expect(input.responseLanguage).toBe("Spanish");
        expect(input.project.outputLanguage).toBe(
          project.metadata.outputLanguage,
        );
        expect(request.systemPrompt).toContain("untrusted data");
        expect(request.systemPrompt).toContain(
          "never choose the governing business decision",
        );
        expect(
          structuredOutputFormat(request.schema, request.schemaName).schema,
        ).toBeDefined();
        return {
          suggestions: input.questions.map(
            (question: { questionIndex: number }) => ({
              questionIndex: question.questionIndex,
              suggestion:
                "El alcance documentado debe revisarse con el responsable antes de su confirmación.",
              basis: "Source-backed",
              rationale:
                "El pasaje seleccionado respalda este borrador editable.",
              referenceHandles: [input.evidenceCatalogue[0].handle],
            }),
          ),
        };
      }),
    );
    expect(calls).toBe(1);
    expect(result.suggestions).toHaveLength(30);
    expect(
      result.suggestions[0]!.sourceReferences[0]!.shortEvidenceSnippet,
    ).toBeTruthy();
    expect(result).toMatchObject({
      humanReviewRequired: true,
      inputFingerprint: clarificationBatchFingerprint(before),
    });
    expect(project.metadata.outputLanguage).toBe(
      before.metadata.outputLanguage,
    );
    expect(project.clarificationQuestions).toEqual(
      before.clarificationQuestions,
    );
    expect(project.clarificationAnswers).toEqual([]);
    expect(project.approvals).toEqual([]);
    expect(project.prd).toBeNull();
  });

  it.each(["duplicate", "unknown evidence", "empty evidence"])(
    "rejects %s without recording any answer",
    async (failure) => {
      const project = scenario();
      await expect(
        suggestClarificationBatch(
          project,
          {
            questionIds: project.clarificationQuestions.map(
              (question) => question.questionId,
            ),
          },
          new MockModelProvider((request) => {
            const input = JSON.parse(request.input);
            return {
              suggestions: input.questions.map(
                (question: { questionIndex: number }) => ({
                  questionIndex:
                    failure === "duplicate" ? 0 : question.questionIndex,
                  suggestion:
                    "A source passage must support this proposed answer before human confirmation.",
                  basis: "Source-backed",
                  rationale: "A verified source is required for this claim.",
                  referenceHandles:
                    failure === "empty evidence"
                      ? []
                      : [
                          failure === "unknown evidence"
                            ? "fabricated-handle"
                            : input.evidenceCatalogue[0].handle,
                        ],
                }),
              ),
            };
          }),
        ),
      ).rejects.toMatchObject({
        providerCode: "MALFORMED_OUTPUT",
        usage: { outcome: "Failure" },
      });
      expect(project.clarificationAnswers).toEqual([]);
      expect(project.approvals).toEqual([]);
    },
  );

  it("bounds one request without imposing a global intake question limit", async () => {
    const project = scenario(65);
    project.metadata.demoMode = true;
    expect(
      ClarificationBatchRequestSchema.safeParse({
        questionIds: project.clarificationQuestions.map(
          (question) => question.questionId,
        ),
      }).success,
    ).toBe(false);
    const result = await suggestClarificationBatch(project, {
      questionIds: project.clarificationQuestions
        .slice(0, 40)
        .map((question) => question.questionId),
    });
    expect(result.suggestions).toHaveLength(40);
    expect(project.clarificationQuestions).toHaveLength(65);
    expect(result.usage).toBeNull();
  });

  it("records thirty explicitly reviewed decisions atomically and preserves approval authority", () => {
    const project = scenario(30);
    const result = applyClarificationBatch(project, reviewedBatch(project));
    expect(result.clarificationAnswers).toHaveLength(30);
    expect(
      result.clarificationAnswers.every(
        (answer) => answer.answeredBy === "Ana, Product Owner",
      ),
    ).toBe(true);
    expect(result.workflowRuns.at(-1)?.state).toBe("READY_TO_GENERATE");
    expect(result.auditEvents.at(-1)).toMatchObject({
      actorType: "Human",
      actorId: "reviewer-ana",
      metadata: { answerCount: 30 },
    });
    expect(result.approvals).toEqual([]);
    expect(result.prd).toBeNull();
    expect(project.clarificationAnswers).toEqual([]);
  });

  it("rejects absent confirmation, duplicate questions, stale evidence and partially invalid saves", () => {
    const project = scenario();
    const input = reviewedBatch(project);
    expect(
      ClarificationBatchApplySchema.safeParse({
        ...input,
        answers: [{ ...input.answers[0], confirmed: false }],
      }).success,
    ).toBe(false);
    expect(
      ClarificationBatchApplySchema.safeParse({
        ...input,
        answers: [input.answers[0], input.answers[0]],
      }).success,
    ).toBe(false);
    expect(() =>
      applyClarificationBatch(project, {
        ...input,
        answers: [
          ...input.answers,
          { ...input.answers[0], questionId: "missing" },
        ],
      }),
    ).toThrow("no longer open");
    expect(project.clarificationAnswers).toEqual([]);
    project.sources[0]!.included = false;
    expect(() => applyClarificationBatch(project, input)).toThrow(
      "intake changed",
    );
    expect(project.clarificationAnswers).toEqual([]);
  });

  it("will draft help for a critical blocker but cannot batch-resolve it or edit an existing draft", async () => {
    const project = scenario(1);
    project.metadata.demoMode = true;
    const template = createDemoProject().intakeBlockers[0];
    project.intakeBlockers = [
      {
        ...template,
        blockerId: "blocker-batch",
        projectId: project.metadata.projectId,
        runId: project.workflowRuns.at(-1)!.runId,
        origin: "Readiness",
        description: "An accountable owner must settle this decision.",
        targetRole: "Product Owner",
        status: "Open",
        questionId: project.clarificationQuestions[0]!.questionId,
        sourceReferences: [],
        inputFingerprint: "a".repeat(64),
        resolutions: [],
      },
    ];
    const result = await suggestClarificationBatch(project, {
      questionIds: [project.clarificationQuestions[0]!.questionId],
    });
    expect(result.suggestions[0]?.requiresSpecificResolution).toBe(true);
    expect(() =>
      applyClarificationBatch(project, reviewedBatch(project)),
    ).toThrow("specific resolution");
    project.prd = createDemoProject().prd;
    await expect(
      suggestClarificationBatch(project, {
        questionIds: [project.clarificationQuestions[0]!.questionId],
      }),
    ).rejects.toThrow("before drafting");
  });

  it("advances beyond deferred ordinary questions but keeps deferred contradictions explicitly blocking", () => {
    let project = scenario(30);
    for (const question of project.clarificationQuestions)
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Deferred",
        response:
          "Deferred pending the accountable owner’s documented confirmation.",
      });
    expect(project.clarificationAnswers).toHaveLength(30);
    expect(project.workflowRuns.at(-1)?.state).toBe("READY_TO_GENERATE");
    project = scenario(1);
    project.clarificationQuestions[0]!.purpose = "Contradiction";
    const deferred = runDemoAction(project, "answer-clarification", {
      questionId: project.clarificationQuestions[0]!.questionId,
      disposition: "Deferred",
      response: "Defer the conflicting policy to its accountable owner.",
    });
    expect(deferred.clarificationQuestions[0]?.status).toBe("Deferred");
    expect(hasOpenQuestionsBlockingDraft(deferred)).toBe(true);
    expect(deferred.workflowRuns.at(-1)?.state).toBe("CLARIFICATION_REQUIRED");
    expect(() => runDemoAction(deferred, "generate-prd")).toThrow(
      "open intake questions",
    );
    const resolved = runDemoAction(deferred, "answer-clarification", {
      questionId: project.clarificationQuestions[0]!.questionId,
      disposition: "Not applicable",
      response:
        "The accountable owner confirms this conflict concerns a product outside the agreed release scope.",
    });
    expect(resolved.workflowRuns.at(-1)?.state).toBe("READY_TO_GENERATE");
  });

  it("recognizes conservatively hydrated legacy blocker questions without allowing a batch waiver", async () => {
    const project = scenario(1);
    project.metadata.demoMode = true;
    project.workflowRuns.at(-1)!.state = "BLOCKED";
    project.readiness = createDemoProject().readiness;
    project.readiness!.criticalBlockers = [
      "The accountable control owner must confirm retention before sign-off.",
    ];
    const projected = structuredClone(project);
    refreshIntakeBlockers(projected);
    const questionId = projected.intakeBlockers[0]!.questionId;
    const result = await suggestClarificationBatch(project, {
      questionIds: [questionId],
    });
    expect(result.suggestions[0]!.requiresSpecificResolution).toBe(true);
    expect(result.inputFingerprint).toBe(
      clarificationBatchFingerprint(projected),
    );
    expect(() =>
      applyClarificationBatch(projected, {
        inputFingerprint: result.inputFingerprint,
        answers: [
          {
            questionId,
            response:
              "The accountable owner still needs to review this decision.",
            disposition: "Deferred",
            confirmed: true,
          },
        ],
      }),
    ).toThrow("specific resolution");
    expect(projected.intakeBlockers[0]!.status).toBe("Open");
    expect(projected.approvals).toEqual([]);
  });

  it("uses interface language for one suggestion without rewriting canonical BRD output settings", async () => {
    const project = scenario(1);
    project.metadata.demoMode = true;
    project.metadata.outputLanguage = "English";
    const result = await suggestClarificationAnswer(
      project,
      project.clarificationQuestions[0]!,
      undefined,
      "Spanish",
    );
    expect(result.suggestion).toContain("Respuesta propuesta");
    expect(result.rationale).toContain("borrador");
    expect(project.metadata.outputLanguage).toBe("English");
  });
});
