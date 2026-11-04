import { createHash } from "node:crypto";
import {
  CanonicalProjectSchema,
  OutputLanguageSchema,
  type CanonicalProject,
  type ClarificationQuestion,
  type ReadinessAnalysis,
  type OutputLanguage,
} from "@/lib/schemas";
import { loadWorkspacePrompt } from "@/lib/ai/workspace-assets";
import type { ModelProvider } from "@/lib/ai/provider";
import { LiveModelCallError } from "@/lib/ai/workflow-orchestrator";
import { transitionWorkflow } from "@/lib/workflow/state-machine";
import { buildAuthoredEvidenceCatalogue } from "@/lib/ai/authored-evidence";
import {
  decodeIntakeConsistencyReview,
  intakeConsistencyEvidenceSchema,
  recordedIntakeResolutionCatalogue,
} from "@/lib/ai/intake-consistency-evidence";
import {
  addIntakeBlockers,
  hasCurrentIntakeDraftOverride,
  intakeDraftAllowed,
  openIntakeBlockers,
  refreshIntakeBlockers,
} from "@/lib/workflow/intake-blockers";
import { interfaceText } from "@/lib/ux/interface-copy";

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
function questionContext(question: ClarificationQuestion) {
  const {
    questionId: _id,
    projectId: _project,
    status: _status,
    ...context
  } = question;
  void _id;
  void _project;
  void _status;
  return context;
}
function evidenceFingerprint(project: CanonicalProject): string {
  return digest({
    scope: { ...project.metadata, createdAt: undefined, updatedAt: undefined },
    sources: project.sources.map((source) => [
      source.documentId,
      source.checksum,
      source.included,
      source.authority,
      source.extractionStatus,
      digest(source.chunks.map((chunk) => [chunk.chunkId, chunk.text])),
    ]),
    stakeholders: project.stakeholderInputs.map((entry) => [
      entry.stakeholderId,
      entry.name,
      entry.targetRole,
      entry.inputStatus,
      entry.response,
    ]),
  });
}
export function intakeFingerprint(
  project: CanonicalProject,
  responseLanguage: OutputLanguage = project.metadata.outputLanguage,
): string {
  return digest([
    "intake-consistency-check-v4",
    responseLanguage,
    evidenceFingerprint(project),
    project.clarificationQuestions,
    project.clarificationAnswers.map((answer) => [
      answer.questionId,
      answer.disposition,
      answer.response,
      answer.answeredBy,
    ]),
    project.intakeBlockers,
    project.intakeDraftOverride,
    recordedIntakeResolutionCatalogue(project),
  ]);
}

function demoContradictions(
  project: CanonicalProject,
  responseLanguage: OutputLanguage,
): string[] {
  const entries = project.stakeholderInputs.filter(
    (entry) => entry.inputStatus === "Contributed",
  );
  const conflicts: string[] = [];
  const negation = /\b(?:not|never|exclude|excluded|no|nunca|fuera)\b/i;
  const words = (text: string) =>
    new Set(
      text
        .toLowerCase()
        .match(/[a-záéíóúñ]{3,}/g)
        ?.filter(
          (word) =>
            ![
              "not",
              "never",
              "exclude",
              "excluded",
              "must",
              "shall",
              "should",
              "the",
              "and",
              "for",
              "nunca",
              "fuera",
              "debe",
              "los",
              "las",
              "que",
            ].includes(word),
        ) ?? [],
    );
  for (let left = 0; left < entries.length; left++)
    for (let right = left + 1; right < entries.length; right++) {
      const a = entries[left]!;
      const b = entries[right]!;
      const aw = words(a.response);
      const bw = words(b.response);
      const shared = [...aw].filter((word) => bw.has(word)).length;
      const overlap = shared / Math.max(aw.size, bw.size, 1);
      // Stable question/document IDs are labels, not numeric policy decisions.
      // Compare actual quantities only when both statements name the same unit.
      const quantities = (response: string): Map<string, string[]> => {
        const result = new Map<string, string[]>();
        const pattern =
          /\b(\d+(?:[.,]\d+)?)\s*(requests? per second|solicitudes? por segundo|days?|hours?|minutes?|seconds?|years?|months?|percent|por ciento|días?|horas?|minutos?|segundos?|años?|meses?|%)(?![A-Za-záéíóúñ])/gi;
        for (const match of response.matchAll(pattern)) {
          const unit = match[2]!.toLowerCase().replace(/s$/, "");
          const amount = match[1]!.replace(",", ".");
          result.set(unit, [...(result.get(unit) ?? []), amount]);
        }
        return result;
      };
      const quantitiesA = quantities(a.response);
      const quantitiesB = quantities(b.response);
      const conflictingQuantity = [...quantitiesA].some(([unit, amounts]) => {
        const other = quantitiesB.get(unit);
        return (
          other !== undefined &&
          JSON.stringify([...amounts].sort()) !==
            JSON.stringify([...other].sort())
        );
      });
      if (
        shared >= 2 &&
        overlap >= 0.5 &&
        (negation.test(a.response) !== negation.test(b.response) ||
          conflictingQuantity)
      )
        conflicts.push(
          responseLanguage === "Spanish"
            ? `${a.name} (${interfaceText("es", a.targetRole)}) y ${b.name} (${interfaceText("es", b.targetRole)}) expresaron posturas contradictorias (citas originales): "${a.response.slice(0, 500)}" / "${b.response.slice(0, 500)}".`
            : `${a.name} (${a.targetRole}) and ${b.name} (${b.targetRole}) gave conflicting positions: "${a.response.slice(0, 500)}" / "${b.response.slice(0, 500)}".`,
        );
    }
  return conflicts;
}

/** Models can add questions; only recorded human answers can close them. */
export async function checkIntakeConsistency(
  raw: CanonicalProject,
  provider?: ModelProvider,
  correlationId = "intake-consistency",
  requestedResponseLanguage?: OutputLanguage,
): Promise<CanonicalProject> {
  const project = CanonicalProjectSchema.parse(structuredClone(raw));
  const responseLanguage = OutputLanguageSchema.parse(
    requestedResponseLanguage ?? project.metadata.outputLanguage,
  );
  refreshIntakeBlockers(project, responseLanguage);
  const fingerprint = intakeFingerprint(project, responseLanguage);
  if (
    project.workflowRuns.at(-1)?.state !== "READY_TO_GENERATE" ||
    !intakeDraftAllowed(project)
  )
    throw Object.assign(
      new Error(
        "Complete the open intake questions before checking readiness for drafting.",
      ),
      { code: "CONFLICT" },
    );
  const mode = project.metadata.demoMode ? "Deterministic demo" : "Model";
  const prompt = project.metadata.demoMode
    ? null
    : await loadWorkspacePrompt(
        project,
        "prompts/intake-consistency-v5.md",
        "readiness",
      );
  if (
    project.intakeConsistency?.fingerprint === fingerprint &&
    project.intakeConsistency.mode === mode &&
    project.intakeConsistency.promptChecksum ===
      (prompt?.record.checksum ?? null)
  )
    return project;
  let contradictions = demoContradictions(project, responseLanguage);
  let critical: string[] = [];
  let modelQuestions: ClarificationQuestion[] = [];
  let activeConflictQuestions = new Map<string, ClarificationQuestion>();
  let criticalQuestions = new Map<string, ClarificationQuestion>();
  let reviewedBlockerIds: string[] = [];
  if (!project.metadata.demoMode) {
    if (!provider)
      throw new Error("A model provider is required for intake consistency.");
    const evidenceCatalogue = buildAuthoredEvidenceCatalogue(project);
    const recordedResolutions = recordedIntakeResolutionCatalogue(project);
    const wireSchema = intakeConsistencyEvidenceSchema(
      evidenceCatalogue,
      recordedResolutions,
    );
    const sourceCatalogue = project.sources
      .filter(
        (source) => source.included && source.extractionStatus === "Extracted",
      )
      .map((source) => ({
        documentId: source.documentId,
        authority: source.authority,
        chunks: source.chunks.map((chunk) => ({
          chunkId: chunk.chunkId,
          pageNumber: chunk.pageNumber,
          sectionHeading: chunk.sectionHeading,
        })),
      }));
    const input = JSON.stringify({
      responseLanguage,
      metadata: project.metadata,
      stakeholders: project.stakeholderInputs,
      humanAnswers: project.clarificationAnswers,
      intakeBlockers: project.intakeBlockers,
      draftingOverride: project.intakeDraftOverride,
      questions: project.clarificationQuestions,
      sourceCatalogue,
      evidenceCatalogue,
      recordedResolutions,
    });
    if (input.length > 200_000)
      throw Object.assign(
        new Error(
          "The source set is too large for the bounded intake consistency check.",
        ),
        { code: "MODEL_INPUT_TOO_LARGE" },
      );
    const result = await provider.generate({
      projectId: project.metadata.projectId,
      runId: project.workflowRuns.at(-1)!.runId,
      workflowStep: "readiness",
      promptVersion: prompt!.record.version,
      systemPrompt: prompt!.content,
      input,
      schemaName: "intake_consistency_evidence_v3",
      schema: wireSchema,
      maxOutputTokens: 8_000,
    });
    if (!result.ok)
      throw new LiveModelCallError(
        result.error.message,
        result.error.code,
        result.usage,
        prompt!.record,
      );
    const parsed = wireSchema.safeParse(result.data);
    if (!parsed.success)
      throw new LiveModelCallError(
        "The consistency review did not match the canonical contract.",
        "MALFORMED_OUTPUT",
        { ...result.usage, outcome: "Failure" },
        prompt!.record,
      );
    let review: ReadinessAnalysis;
    try {
      const decoded = decodeIntakeConsistencyReview(
        project,
        parsed.data,
        evidenceCatalogue,
        recordedResolutions,
      );
      review = decoded.analysis;
      activeConflictQuestions = decoded.activeConflictQuestions;
      criticalQuestions = decoded.criticalQuestions;
      reviewedBlockerIds = decoded.reviewedBlockerIds;
    } catch {
      throw new LiveModelCallError(
        "The consistency review returned unsupported evidence selections.",
        "MALFORMED_OUTPUT",
        { ...result.usage, outcome: "Failure" },
        prompt!.record,
      );
    }
    contradictions = [
      ...new Set([
        ...contradictions,
        ...review.contradictions,
        ...review.criticalBlockers,
      ]),
    ];
    critical = review.criticalBlockers;
    modelQuestions = review.clarificationQuestions.map((question) => ({
      ...question,
      status: "Open" as const,
    }));
    project.modelUsage.push(result.usage);
  }
  const evidenceHash = evidenceFingerprint(project);
  const questionIds: string[] = [];
  for (const contradiction of contradictions) {
    if (critical.includes(contradiction)) continue;
    const proposed = activeConflictQuestions.get(contradiction);
    const questionId = `cq-consistency-${digest(
      proposed
        ? [evidenceHash, contradiction, questionContext(proposed)]
        : [evidenceHash, contradiction],
    ).slice(0, 20)}`;
    const existing = project.clarificationQuestions.find(
      (question) => question.questionId === questionId,
    );
    if (
      existing?.status === "Answered" ||
      existing?.status === "Not applicable"
    )
      continue;
    questionIds.push(questionId);
    if (!existing && proposed)
      project.clarificationQuestions.push({
        ...proposed,
        questionId,
        status: "Open",
      });
    else if (!existing)
      project.clarificationQuestions.push({
        questionId,
        projectId: project.metadata.projectId,
        question:
          `${responseLanguage === "Spanish" ? "Resuelve este conflicto con los participantes identificados:" : "Resolve this intake conflict with the named contributors:"} ${contradiction}`.slice(
            0,
            1_000,
          ),
        priority: critical.includes(contradiction) ? "Critical" : "High",
        affectedSection:
          proposed?.affectedSection ??
          (responseLanguage === "Spanish"
            ? "Contexto y alcance de negocio"
            : "Business context and scope"),
        affectedRequirementId: null,
        targetRole: proposed?.targetRole ?? "Product Owner",
        purpose: "Contradiction",
        stakeholderId: null,
        sourceReferences: proposed?.sourceReferences ?? [],
        rationale:
          responseLanguage === "Spanish"
            ? "Las aportaciones de los participantes o las fuentes han cambiado. Registra una resolución del responsable; una propuesta o un supuesto no resuelven este conflicto."
            : "Contributor or source input changed. Record an accountable human resolution; a suggestion or assumption cannot settle this conflict.",
        status: "Open",
      });
  }
  addIntakeBlockers(
    project,
    critical,
    "Consistency",
    modelQuestions,
    criticalQuestions,
  );
  refreshIntakeBlockers(project, responseLanguage);
  questionIds.push(
    ...openIntakeBlockers(project)
      .filter(
        (blocker) =>
          !project.intakeDraftOverride?.blockerIds.includes(blocker.blockerId),
      )
      .map((blocker) => blocker.questionId),
  );
  for (const proposed of modelQuestions.filter(
    (question) =>
      ![
        ...activeConflictQuestions.values(),
        ...criticalQuestions.values(),
      ].some((bound) => bound.questionId === question.questionId),
  )) {
    const questionId = `cq-consistency-gap-${digest([evidenceHash, questionContext(proposed)]).slice(0, 20)}`;
    const existing = project.clarificationQuestions.find(
      (question) => question.questionId === questionId,
    );
    if (
      existing?.status === "Answered" ||
      existing?.status === "Not applicable" ||
      (existing?.status === "Deferred" && proposed.purpose !== "Contradiction")
    )
      continue;
    questionIds.push(questionId);
    if (!existing)
      project.clarificationQuestions.push({
        ...proposed,
        questionId,
        projectId: project.metadata.projectId,
        stakeholderId: project.stakeholderInputs.some(
          (entry) => entry.stakeholderId === proposed.stakeholderId,
        )
          ? proposed.stakeholderId
          : null,
      });
  }
  const timestamp = new Date(
    Math.max(Date.now(), Date.parse(project.metadata.updatedAt) + 1),
  ).toISOString();
  project.intakeConsistency = {
    fingerprint,
    checkedAt: timestamp,
    mode,
    promptVersion: prompt?.record.version ?? null,
    promptChecksum: prompt?.record.checksum ?? null,
    contradictions,
    questionIds,
    reviewedBlockerIds,
  };
  if (questionIds.length || !intakeDraftAllowed(project)) {
    const run = project.workflowRuns.at(-1)!;
    const transition = transitionWorkflow(run, {
      newState:
        openIntakeBlockers(project).length &&
        !hasCurrentIntakeDraftOverride(project)
          ? "BLOCKED"
          : "CLARIFICATION_REQUIRED",
      timestamp,
      actorType: "System",
      actorId: "intake-consistency-policy",
      reason:
        "The updated contributor and source context contains unresolved conflicts. Human clarification is required before drafting.",
      correlationId,
    });
    project.workflowRuns[project.workflowRuns.length - 1] = transition.run;
    project.auditEvents.push(transition.auditEvent);
    if (project.readiness)
      project.readiness.clarificationQuestions = structuredClone(
        project.clarificationQuestions,
      );
  }
  project.metadata.updatedAt = timestamp;
  return CanonicalProjectSchema.parse(project);
}
