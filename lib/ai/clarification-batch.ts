import { z } from "zod";
import {
  ClarificationSuggestionSchema,
  type CanonicalProject,
} from "@/lib/schemas/canonical";
import {
  ClarificationBatchRequestSchema,
  ClarificationBatchSuggestionResultSchema,
} from "@/lib/schemas/clarification-batch";
import { ClarificationEvidenceSuggestionSchema } from "@/lib/schemas/clarification-evidence-suggestion";
import { type ModelProvider } from "@/lib/ai/provider";
import {
  LiveModelCallError,
  LiveModelInputError,
} from "@/lib/ai/workflow-orchestrator";
import {
  buildReadinessEvidenceCatalogue,
  expandVerifiedEvidenceHandles,
  verifiedEvidenceHandleSchema,
} from "@/lib/ai/readiness-semantics";
import { suggestClarificationAnswer } from "@/lib/ai/clarification-suggestion";
import { loadWorkspacePrompt } from "@/lib/ai/workspace-assets";
import {
  assertClarificationIntakeEditable,
  clarificationBatchFingerprint,
} from "@/lib/workflow/clarification-batch";
import { refreshIntakeBlockers } from "@/lib/workflow/intake-blockers";
import { assertDemoFixtureEnabled } from "@/lib/workflow/demo-fixture-policy";
import { curatedDemoClarification } from "@/fixtures/demo-clarification-answers";

export async function suggestClarificationBatch(
  project: CanonicalProject,
  payload: unknown,
  provider?: ModelProvider,
) {
  const request = ClarificationBatchRequestSchema.parse(payload);
  assertDemoFixtureEnabled(request.demoFixture);
  assertClarificationIntakeEditable(project);
  refreshIntakeBlockers(
    project,
    request.responseLanguage ?? request.outputLanguage,
  );
  const questions = request.questionIds.map((id) => {
    const question = project.clarificationQuestions.find(
      (entry) => entry.questionId === id,
    );
    if (!question || !["Open", "Deferred"].includes(question.status))
      throw Object.assign(
        new Error("Choose only current open or deferred questions."),
        { code: "CONFLICT" },
      );
    return question;
  });
  const inputFingerprint = clarificationBatchFingerprint(project);
  const outputLanguage =
    request.responseLanguage ??
    request.outputLanguage ??
    project.metadata.outputLanguage;
  const needsResolution = (questionId: string) =>
    questions.some(
      (question) =>
        question.questionId === questionId &&
        question.purpose === "Contradiction",
    ) ||
    project.intakeBlockers.some((blocker) => blocker.questionId === questionId);
  if (project.metadata.demoMode || request.demoFixture) {
    if (
      request.demoFixture &&
      questions.some(
        (question) =>
          !curatedDemoClarification(project, question, outputLanguage),
      )
    )
      throw Object.assign(
        new Error(
          "The current questions or sources do not match the curated demo example. Review them individually or reset the demonstration.",
        ),
        { code: "CONFLICT" },
      );
    const suggestions = await Promise.all(
      questions.map(async (question) => {
        const { suggestion, basis, rationale, sourceReferences } =
          request.demoFixture
            ? curatedDemoClarification(project, question, outputLanguage)!
            : await suggestClarificationAnswer(
                project,
                question,
                undefined,
                outputLanguage,
              );
        return {
          questionId: question.questionId,
          suggestion,
          basis,
          rationale,
          sourceReferences,
          requiresSpecificResolution: needsResolution(question.questionId),
        };
      }),
    );
    return {
      ...ClarificationBatchSuggestionResultSchema.parse({
        inputFingerprint,
        suggestions,
        humanReviewRequired: true,
        model: "demo-intake-agent",
        latencyMs: 0,
        totalTokens: 0,
        ...(request.demoFixture ? { demoFixture: true } : {}),
      }),
      usage: null,
    };
  }
  if (!provider)
    throw new Error("A model provider is required outside demo mode.");
  const evidenceCatalogue = buildReadinessEvidenceCatalogue(project, {
    clarificationQuestions: questions,
  });
  if (evidenceCatalogue.length > 998)
    throw new LiveModelInputError(
      "The selected evidence exceeds the bounded suggestion catalogue.",
    );
  const itemSchema = ClarificationEvidenceSuggestionSchema.extend({
    questionIndex: z
      .number()
      .int()
      .min(0)
      .max(questions.length - 1),
    referenceHandles: verifiedEvidenceHandleSchema(evidenceCatalogue, 998),
  });
  const wireSchema = z
    .object({ suggestions: z.array(itemSchema).length(questions.length) })
    .strict();
  const prompt = await loadWorkspacePrompt(
    project,
    "prompts/clarification-batch-v3.md",
    "readiness",
  );
  const input = JSON.stringify({
    project: project.metadata,
    responseLanguage: outputLanguage,
    questions: questions.map((question, questionIndex) => ({
      questionIndex,
      ...question,
      requiresSpecificResolution: needsResolution(question.questionId),
    })),
    previousAnswers: project.clarificationAnswers,
    stakeholders: project.stakeholderInputs,
    evidenceCatalogue,
  });
  const configuredLimit = Number(process.env.MODEL_MAX_INPUT_CHARS);
  const inputLimit =
    Number.isInteger(configuredLimit) && configuredLimit >= 10_000
      ? Math.min(configuredLimit, 2_000_000)
      : 200_000;
  if (input.length > inputLimit)
    throw new LiveModelInputError(
      "The selected suggestion context exceeds the configured model input limit. Review a smaller group of questions.",
    );
  const result = await provider.generate({
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)!.runId,
    workflowStep: "readiness",
    promptVersion: prompt.record.version,
    systemPrompt: prompt.content,
    input,
    schemaName: "clarification_batch_suggestions_v1",
    schema: wireSchema,
    maxOutputTokens: Math.min(24_000, Math.max(3_000, questions.length * 600)),
  });
  if (!result.ok)
    throw new LiveModelCallError(
      result.error.message,
      result.error.code,
      result.usage,
      prompt.record,
    );
  try {
    const parsed = wireSchema.parse(result.data);
    if (
      new Set(parsed.suggestions.map((entry) => entry.questionIndex)).size !==
      questions.length
    )
      throw new Error(
        "Each selected question requires exactly one suggestion.",
      );
    const suggestions = parsed.suggestions
      .map(({ questionIndex, referenceHandles, ...answer }) => {
        const suggestion = ClarificationSuggestionSchema.parse({
          ...answer,
          sourceReferences: expandVerifiedEvidenceHandles(
            project,
            referenceHandles,
            evidenceCatalogue,
          ),
        });
        if (
          suggestion.basis === "Source-backed" &&
          !suggestion.sourceReferences.length
        )
          throw new Error(
            "A source-backed response must cite verified evidence.",
          );
        const questionId = questions[questionIndex]!.questionId;
        return {
          questionId,
          ...suggestion,
          requiresSpecificResolution: needsResolution(questionId),
        };
      })
      .sort(
        (a, b) =>
          request.questionIds.indexOf(a.questionId) -
          request.questionIds.indexOf(b.questionId),
      );
    return {
      ...ClarificationBatchSuggestionResultSchema.parse({
        inputFingerprint,
        suggestions,
        humanReviewRequired: true,
        model: result.usage.model,
        latencyMs: result.usage.latencyMs,
        totalTokens: result.usage.totalTokens,
      }),
      usage: result.usage,
    };
  } catch {
    throw new LiveModelCallError(
      "The batch did not contain one valid, evidence-grounded suggestion per question. No answers were recorded.",
      "MALFORMED_OUTPUT",
      { ...result.usage, outcome: "Failure" },
      prompt.record,
    );
  }
}
