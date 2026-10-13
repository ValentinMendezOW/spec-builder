import {
  ClarificationSuggestionSchema,
  type CanonicalProject,
  type ClarificationQuestion,
} from "@/lib/schemas";
import { validateSourceReference } from "@/lib/validation/deterministic-validator";
import { LiveModelCallError } from "@/lib/ai/workflow-orchestrator";
import { loadWorkspacePrompt } from "@/lib/ai/workspace-assets";
import type { ModelProvider } from "@/lib/ai/provider";

export async function suggestClarificationAnswer(
  project: CanonicalProject,
  question: ClarificationQuestion,
  provider?: ModelProvider,
) {
  if (project.metadata.demoMode) {
    return {
      suggestion:
        project.metadata.outputLanguage === "Spanish"
          ? `Respuesta propuesta para ${question.targetRole}: Confirma la decisión para "${question.question}" con las fuentes seleccionadas, identifica al responsable y declara cualquier gap de evidencia o alcance antes de redactar.`
          : `Proposed response for ${question.targetRole}: Confirm the decision for "${question.question}" against the selected sources, identify the accountable owner, and state any unresolved evidence or scope gaps before drafting.`,
      basis: "Proposed assumption" as const,
      rationale:
        "This is a starting point for the named contributor to complete and confirm; it is not a recorded stakeholder answer.",
      sourceReferences: [],
      humanReviewRequired: true as const,
      model: "demo-intake-agent",
      latencyMs: 0,
      totalTokens: 0,
      usage: null,
    };
  }
  if (!provider)
    throw new Error("A model provider is required outside demo mode.");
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
    "prompts/clarification-suggestion-v2.md",
    "readiness",
  );
  const result = await provider.generate({
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)!.runId,
    workflowStep: "readiness",
    promptVersion: prompt.record.version,
    systemPrompt: prompt.content,
    input: JSON.stringify({
      project: project.metadata,
      question,
      previousAnswers: project.clarificationAnswers,
      stakeholders: project.stakeholderInputs,
      sourceContext,
    }),
    schemaName: "clarification_answer_suggestion",
    schema: ClarificationSuggestionSchema,
    maxOutputTokens: 1_500,
  });
  if (!result.ok)
    throw new LiveModelCallError(
      result.error.message,
      result.error.code,
      result.usage,
      prompt.record,
    );
  const parsed = ClarificationSuggestionSchema.safeParse(result.data);
  if (!parsed.success)
    throw new LiveModelCallError(
      "The suggested answer did not match the canonical contract.",
      "MALFORMED_OUTPUT",
      { ...result.usage, outcome: "Failure" },
      prompt.record,
    );
  const suggestion = parsed.data;
  if (
    suggestion.sourceReferences.some(
      (reference) => validateSourceReference(project, reference).length > 0,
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
