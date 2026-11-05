import {
  ClarificationSuggestionSchema,
  ClarificationEvidenceSuggestionSchema,
  OutputLanguageSchema,
  type CanonicalProject,
  type ClarificationQuestion,
} from "@/lib/schemas";
import {
  LiveModelCallError,
  LiveModelInputError,
} from "@/lib/ai/workflow-orchestrator";
import {
  buildReadinessEvidenceCatalogue,
  expandVerifiedEvidenceHandles,
  isExactReadinessReference,
  verifiedEvidenceHandleSchema,
} from "@/lib/ai/readiness-semantics";
import { loadWorkspacePrompt } from "@/lib/ai/workspace-assets";
import type { ModelProvider } from "@/lib/ai/provider";
import { interfaceText } from "@/lib/ux/interface-copy";
import { operationQuotedDetail } from "@/lib/workflow/operation-narrative-language";
import { curatedDemoClarification } from "@/fixtures/demo-clarification-answers";

export async function suggestClarificationAnswer(
  project: CanonicalProject,
  question: ClarificationQuestion,
  provider?: ModelProvider,
  outputLanguage = project.metadata.outputLanguage,
) {
  const responseLanguage = OutputLanguageSchema.parse(outputLanguage);
  if (project.metadata.demoMode) {
    const curated = curatedDemoClarification(
      project,
      question,
      responseLanguage,
    );
    return {
      ...(curated ?? {
        suggestion:
          responseLanguage === "Spanish"
            ? `Ejemplo de demo / Respuesta propuesta para ${interfaceText("es", question.targetRole)}: No hay una respuesta curada verificable para "${operationQuotedDetail(question.question, responseLanguage)}" en las fuentes actuales. Registra la información que falta y pide una decisión al responsable; este borrador no confirma una regla de negocio.`
            : `Demo example / Proposed response for ${question.targetRole}: No verifiable curated answer is available for "${operationQuotedDetail(question.question, responseLanguage)}" in the current sources. Record the missing information and request an accountable decision; this draft does not confirm a business rule.`,
        basis: "Proposed assumption" as const,
        rationale:
          responseLanguage === "Spanish"
            ? "Es un borrador para que el responsable lo complete y confirme; no es una respuesta registrada."
            : "This is a starting point for the named contributor to complete and confirm; it is not a recorded stakeholder answer.",
        sourceReferences: [],
      }),
      humanReviewRequired: true as const,
      model: "demo-intake-agent",
      latencyMs: 0,
      totalTokens: 0,
      usage: null,
    };
  }
  if (!provider)
    throw new Error("A model provider is required outside demo mode.");
  const evidenceCatalogue = buildReadinessEvidenceCatalogue(project, {
    clarificationQuestions: [question],
  });
  if (evidenceCatalogue.length > 998)
    throw new LiveModelInputError(
      "The selected evidence exceeds the bounded suggestion catalogue.",
    );
  // basis consumes two enum values; the API permits 1000 enum values in total.
  const wireSchema = ClarificationEvidenceSuggestionSchema.extend({
    referenceHandles: verifiedEvidenceHandleSchema(evidenceCatalogue, 998),
  });
  const sourceContext = project.sources
    .filter(
      (source) => source.included && source.extractionStatus === "Extracted",
    )
    .flatMap((source) =>
      source.chunks.map((chunk) => ({
        documentId: source.documentId,
        chunkId: chunk.chunkId,
        pageNumber: chunk.pageNumber,
        sectionHeading: chunk.sectionHeading,
        authority: source.authority,
        text: chunk.text.slice(0, 3_000),
      })),
    )
    .slice(0, 30);
  const prompt = await loadWorkspacePrompt(
    project,
    "prompts/clarification-suggestion-v5.md",
    "readiness",
  );
  const input = JSON.stringify({
    project: project.metadata,
    responseLanguage,
    question,
    previousAnswers: project.clarificationAnswers,
    stakeholders: project.stakeholderInputs,
    sourceContext,
    evidenceCatalogue,
  });
  const configuredLimit = Number(process.env.MODEL_MAX_INPUT_CHARS);
  const inputLimit =
    Number.isInteger(configuredLimit) && configuredLimit >= 10_000
      ? Math.min(configuredLimit, 2_000_000)
      : 200_000;
  if (input.length > inputLimit)
    throw new LiveModelInputError(
      "The selected suggestion context exceeds the configured model input limit.",
    );
  const result = await provider.generate({
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)!.runId,
    workflowStep: "readiness",
    promptVersion: prompt.record.version,
    systemPrompt: prompt.content,
    input,
    schemaName: "clarification_answer_suggestion_v3",
    schema: wireSchema,
    maxOutputTokens: 1_500,
  });
  if (!result.ok)
    throw new LiveModelCallError(
      result.error.message,
      result.error.code,
      result.usage,
      prompt.record,
    );
  const parsed = wireSchema.safeParse(result.data);
  if (!parsed.success)
    throw new LiveModelCallError(
      "The suggested answer did not match the canonical contract.",
      "MALFORMED_OUTPUT",
      { ...result.usage, outcome: "Failure" },
      prompt.record,
    );
  let suggestion: ReturnType<typeof ClarificationSuggestionSchema.parse>;
  try {
    const { referenceHandles, ...answer } = parsed.data;
    suggestion = ClarificationSuggestionSchema.parse({
      ...answer,
      sourceReferences: expandVerifiedEvidenceHandles(
        project,
        referenceHandles,
        evidenceCatalogue,
      ),
    });
  } catch {
    throw new LiveModelCallError(
      "The suggested answer selected unknown, repeated or invalid source evidence.",
      "MALFORMED_OUTPUT",
      { ...result.usage, outcome: "Failure" },
      prompt.record,
    );
  }
  if (
    suggestion.sourceReferences.some(
      (reference) => !isExactReadinessReference(project, reference),
    ) ||
    (suggestion.basis === "Source-backed" &&
      !suggestion.sourceReferences.length)
  )
    throw new LiveModelCallError(
      "The suggested answer did not include valid source evidence. Write a human answer or request another suggestion.",
      "MALFORMED_OUTPUT",
      { ...result.usage, outcome: "Failure" },
      prompt.record,
    );
  return {
    ...suggestion,
    humanReviewRequired: true as const,
    model: result.usage.model,
    latencyMs: result.usage.latencyMs,
    totalTokens: result.usage.totalTokens,
    usage: result.usage,
  };
}
