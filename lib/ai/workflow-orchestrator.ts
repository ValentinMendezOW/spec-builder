import { z } from "zod";
import {
  ChangeRecordSchema,
  JiraWorkItemSchema,
  ModelReviewResponseSchema,
  PRDDocumentSchema,
  ReadinessAnalysisSchema,
  OutputLanguageSchema,
  TargetedRevisionResponseSchema,
  type CanonicalProject,
  type ModelUsage,
  type PromptVersion,
  type OutputLanguage,
  type PRDSection,
  type ReviewFinding,
  type SourceReference,
  type TargetedRevisionResponse,
} from "@/lib/schemas";
import { runDemoAction } from "@/lib/workflow";
import { stakeholderChecklist } from "@/lib/workflow/intake-discovery";
import {
  intakeDraftAllowed,
  refreshIntakeBlockers,
} from "@/lib/workflow/intake-blockers";
import { isEligibleForTargetedRevision } from "@/lib/workflow/revision-policy";
import { artifactLabel, downstreamDeliveryEnabled } from "@/lib/product-scope";
import { validateSourceReference } from "@/lib/validation/deterministic-validator";
import {
  loadWorkspacePrompt,
  readWorkspaceAsset,
} from "@/lib/ai/workspace-assets";
import { CONFIG_FILES, PROMPT_FILES } from "./prompt-registry";
import { projectReviewContext } from "@/lib/ai/review-context";
import {
  assertAuthoredEnumBudget,
  authoredEvidenceSchema,
  buildAuthoredEvidenceCatalogue,
  evidenceHash,
  expandAuthoredEvidence,
  type AuthoredEvidenceCatalogue,
} from "@/lib/ai/authored-evidence";
import {
  applyReadinessMetadataRepair,
  buildReadinessEvidenceCatalogue,
  hasReadinessSemanticIssues,
  READINESS_REPAIR_PROMPT,
  readinessRepairSchema,
  readinessSemanticIssues,
  requiredReadinessQuotationChoices,
} from "@/lib/ai/readiness-semantics";
import type {
  ModelProvider,
  ModelProviderErrorCode,
  ModelRequest,
  ModelWorkflowStep,
} from "./provider";

export type LiveModelAction =
  | "analyze-readiness"
  | "generate-prd"
  | "run-review"
  | "revise-prd"
  | "generate-jira";

export type LiveModelActionOptions = {
  responseLanguage?: OutputLanguage;
  findingIds?: string[];
  correlationId?: string;
};

export class LiveModelCallError extends Error {
  readonly code = "EXTERNAL_SERVICE_ERROR";

  constructor(
    message: string,
    readonly providerCode: ModelProviderErrorCode,
    readonly usage: ModelUsage,
    readonly promptRecord?: PromptVersion,
    readonly rejectedCalls: readonly {
      usage: ModelUsage;
      promptRecord: PromptVersion;
    }[] = [],
  ) {
    super(message);
    this.name = "LiveModelCallError";
  }
}

export class LiveModelInputError extends Error {
  readonly code = "MODEL_INPUT_TOO_LARGE";

  constructor(message: string) {
    super(message);
    this.name = "LiveModelInputError";
  }
}

const DEFAULT_MODEL_MAX_INPUT_CHARS = 200_000;

function modelInputLimit(): number {
  const configuredLimit = Number(process.env.MODEL_MAX_INPUT_CHARS);
  return Number.isInteger(configuredLimit) && configuredLimit >= 10_000
    ? Math.min(configuredLimit, 2_000_000)
    : DEFAULT_MODEL_MAX_INPUT_CHARS;
}

function inputLimitError(inputLimit: number): LiveModelInputError {
  return new LiveModelInputError(
    `The selected workflow context exceeds the live-model input limit of ${inputLimit.toLocaleString("en-US")} characters. Review the complete source, intake and document scope before retrying.`,
  );
}

const outputBudgets: Record<ModelWorkflowStep, number> = {
  readiness: 8_000,
  authoring: 30_000,
  review: 10_000,
  revision: 30_000,
  jira: 20_000,
};

const readinessPriority = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
} as const;

// OpenAI Structured Outputs does not support dynamic-key JSON Schema records.
// Initial authoring needs no change log; revision returns mappings as rows and
// the application converts them back to the canonical record.
const ModelPrdDocumentSchema = PRDDocumentSchema.omit({
  changeLog: true,
}).extend({
  requirements: PRDDocumentSchema.shape.requirements.min(8).max(12),
});
const ModelChangeRecordSchema = ChangeRecordSchema.omit({
  requirementIdMapping: true,
}).extend({
  requirementIdMapping: z.array(
    z
      .object({
        fromRequirementId: z.string().min(1).max(160),
        toRequirementIds: z.array(z.string().min(1).max(160)),
      })
      .strict(),
  ),
});
const ModelTargetedRevisionResponseSchema = z
  .object({
    revisedPrd: ModelPrdDocumentSchema,
    changes: z.array(ModelChangeRecordSchema),
    unresolvedFindingIds: z.array(z.string().min(1).max(160)),
  })
  .strict();
const ModelJiraBacklogSchema = z
  .object({ workItems: z.array(JiraWorkItemSchema).min(2).max(100) })
  .strict();
type ModelPrdDocument = z.infer<typeof ModelPrdDocumentSchema>;
type ModelTargetedRevisionResponse = z.infer<
  typeof ModelTargetedRevisionResponseSchema
>;

async function configuration(
  project: CanonicalProject,
  step: ModelWorkflowStep,
) {
  if (step === "jira") {
    return JSON.parse(
      await readWorkspaceAsset(CONFIG_FILES.jiraFieldMapping),
    ) as unknown;
  }
  if (step !== "authoring" && step !== "review") return null;
  const profilePath = project.metadata.technologyProfileId.includes("api")
    ? CONFIG_FILES.apiMicroserviceProfile
    : CONFIG_FILES.bankingWebProfile;
  const template = JSON.parse(
    await readWorkspaceAsset(
      downstreamDeliveryEnabled
        ? CONFIG_FILES.prdTemplate
        : CONFIG_FILES.brdTemplate,
    ),
  ) as Record<string, unknown>;
  return {
    prdTemplate: template,
    technologyProfile: JSON.parse(
      await readWorkspaceAsset(profilePath),
    ) as unknown,
  };
}

function sourceCatalogue(project: CanonicalProject, inputLimit: number) {
  let accumulatedCharacters = 0;
  const catalogue = [];
  for (const source of project.sources) {
    if (!source.included || source.extractionStatus !== "Extracted") continue;
    accumulatedCharacters +=
      source.documentId.length +
      source.filename.length +
      source.sourceType.length +
      source.authority.length +
      source.warnings.join("").length;
    if (accumulatedCharacters > inputLimit) throw inputLimitError(inputLimit);
    const chunks = [];
    for (const chunk of source.chunks) {
      accumulatedCharacters +=
        chunk.chunkId.length +
        chunk.text.length +
        (chunk.sectionHeading?.length ?? 0) +
        64;
      if (accumulatedCharacters > inputLimit) throw inputLimitError(inputLimit);
      chunks.push({
        chunkId: chunk.chunkId,
        ordinal: chunk.ordinal,
        text: chunk.text,
        pageNumber: chunk.pageNumber,
        sectionHeading: chunk.sectionHeading,
      });
    }
    catalogue.push({
      documentId: source.documentId,
      filename: source.filename,
      sourceType: source.sourceType,
      authority: source.authority,
      warnings: source.warnings,
      chunks,
    });
  }
  return catalogue;
}

function validSourceReferences(
  project: CanonicalProject,
  references: SourceReference[],
) {
  return references.filter(
    (reference) => validateSourceReference(project, reference).length === 0,
  );
}

async function modelInput(
  project: CanonicalProject,
  step: ModelWorkflowStep,
  inputLimit: number,
  revisionFindings?: ReviewFinding[],
  responseLanguage: OutputLanguage = project.metadata.outputLanguage,
): Promise<string> {
  const shared = {
    responseLanguage,
    project: { ...project.metadata, activeArtifact: artifactLabel },
    sourceCatalogue: sourceCatalogue(project, inputLimit),
    clarificationAnswers: project.clarificationAnswers,
    stakeholderInputs: project.stakeholderInputs,
    intakeBlockers: project.intakeBlockers,
    intakeDraftOverride: project.intakeDraftOverride,
  };
  const payload =
    step === "readiness"
      ? shared
      : step === "authoring"
        ? {
            ...shared,
            readiness: project.readiness,
            configuration: await configuration(project, step),
          }
        : step === "review"
          ? {
              ...shared,
              prd: project.prd,
              deterministicFindings: project.reviewFindings.filter(
                (finding) => finding.source === "Deterministic",
              ),
              configuration: await configuration(project, step),
            }
          : step === "revision"
            ? {
                ...shared,
                previousPrd: project.prd,
                findings: revisionFindings ?? project.reviewFindings,
              }
            : {
                prd: project.prd,
                fieldMapping: await configuration(project, step),
              };
  const original = JSON.stringify(payload);
  // Preserve the existing JSON serialization of optional legacy/config fields.
  return step === "review"
    ? JSON.stringify(projectReviewContext(JSON.parse(original)))
    : original;
}

async function request<T>(
  project: CanonicalProject,
  provider: ModelProvider,
  workflowStep: ModelWorkflowStep,
  schemaName: string,
  schema: ModelRequest<T>["schema"],
  revisionFindings?: ReviewFinding[],
  override?: { promptPath: string; input: string },
  responseLanguage?: OutputLanguage,
) {
  const selectedPromptPath = override?.promptPath ?? PROMPT_FILES[workflowStep];
  const prompt = await loadWorkspacePrompt(
    project,
    selectedPromptPath,
    workflowStep,
  );
  const inputLimit = modelInputLimit();
  const input =
    override?.input ??
    (await modelInput(
      project,
      workflowStep,
      inputLimit,
      revisionFindings,
      responseLanguage,
    ));
  if (input.length > inputLimit) {
    throw inputLimitError(inputLimit);
  }
  const result = await provider.generate({
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)?.runId ?? "run-live",
    workflowStep,
    promptVersion: prompt.record.version,
    systemPrompt: prompt.content,
    input,
    schemaName,
    schema,
    maxOutputTokens: outputBudgets[workflowStep],
  });
  if (!result.ok) {
    throw new LiveModelCallError(
      result.error.message,
      result.error.code,
      result.usage,
      prompt.record,
    );
  }
  const parsed = schema.safeParse(result.data);
  if (!parsed.success)
    throw new LiveModelCallError(
      "The model response did not match the canonical output contract.",
      "MALFORMED_OUTPUT",
      { ...result.usage, outcome: "Failure" },
      prompt.record,
    );
  return { ...result, data: parsed.data, promptRecord: prompt.record };
}

async function authoredInput(
  project: CanonicalProject,
  step: "authoring" | "revision",
  evidenceCatalogue: AuthoredEvidenceCatalogue,
  findings?: ReviewFinding[],
  responseLanguage?: OutputLanguage,
): Promise<string> {
  const context = JSON.parse(
    await modelInput(
      project,
      step,
      modelInputLimit(),
      findings,
      responseLanguage,
    ),
  ) as Record<string, unknown>;
  return JSON.stringify({ ...context, evidenceCatalogue });
}

function recordEvidenceTransformation(
  project: CanonicalProject,
  usage: ModelUsage,
  catalogue: AuthoredEvidenceCatalogue,
  wireOutput: unknown,
  canonicalOutput: unknown,
): void {
  project.auditEvents.push({
    eventId: `audit-evidence-${usage.callId}`,
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)?.runId ?? usage.runId,
    previousState: null,
    newState: null,
    timestamp: new Date().toISOString(),
    actorType: "System",
    actorId: "evidence-resolver-v1",
    reason:
      "Expanded model-selected evidence handles from the exact selected-source snapshot.",
    relatedArtifactVersion: project.prd?.version ?? null,
    modelCallId: usage.callId,
    correlationId: `${usage.callId}-evidence`,
    metadata: {
      transformationVersion: "authored-evidence-leaves-v2",
      sourceHash: catalogue.sourceHash,
      catalogueHash: evidenceHash(catalogue),
      wireOutputHash: evidenceHash(wireOutput),
      canonicalOutputHash: evidenceHash(canonicalOutput),
      evidenceChoiceCount: catalogue.choices.length,
    },
  });
}

function workflowConflict(message: string): Error {
  return Object.assign(new Error(message), { code: "CONFLICT" });
}

function assertActionState(
  project: CanonicalProject,
  action: LiveModelAction,
): void {
  const state = project.workflowRuns.at(-1)?.state;
  if (
    action === "generate-jira" &&
    state !== "APPROVED" &&
    state !== "EXPORTED"
  ) {
    throw workflowConflict(
      `generate-jira requires workflow state APPROVED or EXPORTED; current state is ${state ?? "unknown"}.`,
    );
  }
  if (action === "generate-jira") return;
  const requiredState: Record<LiveModelAction, string> = {
    "analyze-readiness": "SOURCES_INGESTED",
    "generate-prd": "READY_TO_GENERATE",
    "run-review": "DETERMINISTIC_VALIDATION",
    "revise-prd": "REVISION_REQUIRED",
    "generate-jira": "APPROVED",
  };
  if (state !== requiredState[action]) {
    throw workflowConflict(
      `${action} requires workflow state ${requiredState[action]}; current state is ${state ?? "unknown"}.`,
    );
  }
}

function safeApplicationError(
  usage: ModelUsage,
  promptRecord?: PromptVersion,
  rejectedCalls: LiveModelCallError["rejectedCalls"] = [],
): LiveModelCallError {
  return new LiveModelCallError(
    "The model response passed schema validation but could not be applied safely.",
    "MALFORMED_OUTPUT",
    { ...usage, outcome: "Failure" },
    promptRecord,
    rejectedCalls,
  );
}

function applyValidatedOutput<T>(
  usage: ModelUsage,
  promptRecord: PromptVersion,
  apply: () => T,
  rejectedCalls: LiveModelCallError["rejectedCalls"] = [],
): T {
  try {
    return apply();
  } catch {
    throw safeApplicationError(usage, promptRecord, rejectedCalls);
  }
}

function normalizePrd(
  project: CanonicalProject,
  prd: ModelPrdDocument,
  model: string,
  promptVersion: string,
) {
  if (prd.language !== project.metadata.outputLanguage) {
    throw new Error(
      "The authored document language does not match the requested output language.",
    );
  }
  const now = new Date().toISOString();
  const normalized = { ...structuredClone(prd), changeLog: [] };
  normalized.projectId = project.metadata.projectId;
  normalized.title = `${project.metadata.name} ${artifactLabel}`;
  normalized.templateId = project.metadata.prdTemplateId;
  normalized.version = "0.1";
  normalized.status = "Draft";
  normalized.approval = null;
  normalized.generatedBy = model;
  normalized.promptVersion = promptVersion;
  normalized.createdAt = now;
  normalized.updatedAt = now;
  normalized.sourceAppendix = normalized.sourceAppendix.filter((documentId) =>
    project.sources.some(
      (source) => source.included && source.documentId === documentId,
    ),
  );
  const requirementIds = new Set(
    normalized.requirements.map((requirement) => requirement.requirementId),
  );
  const dependencyIds = new Set(
    normalized.dependencies.map((dependency) => dependency.dependencyId),
  );
  const riskIds = new Set(normalized.risks.map((risk) => risk.riskId));
  const openQuestionIds = new Set(
    normalized.openQuestions.map((question) => question.openQuestionId),
  );
  for (const section of normalized.sections) {
    section.requirementIds = section.requirementIds.filter((requirementId) =>
      requirementIds.has(requirementId),
    );
    section.sourceReferences = validSourceReferences(
      project,
      section.sourceReferences,
    );
  }
  const linkedRequirementIds = new Set(
    normalized.sections.flatMap((section) => section.requirementIds),
  );
  // Template IDs are stable across languages; display titles are authored prose.
  const brdSectionIdByCategory: Record<string, string> = {
    Functional: "business-requirements",
    "Non-functional": "service-requirements",
    Data: "data-requirements",
    Integration: "systems-and-integrations",
    Security: "security-privacy-regulatory-controls",
    Privacy: "security-privacy-regulatory-controls",
    "Regulatory or control": "security-privacy-regulatory-controls",
    Operational: "business-requirements",
    Observability: "service-requirements",
    Accessibility: "service-requirements",
  };
  const sectionTitleByCategory: Record<string, string> =
    downstreamDeliveryEnabled
      ? {
          Functional: "Functional requirements",
          "Non-functional": "Non-functional requirements",
          Data: "Data requirements",
          Integration: "Integration requirements",
          Security: "Security, privacy, and control requirements",
          Operational: "Functional requirements",
        }
      : {
          Functional: "Business and functional requirements",
          "Non-functional": "Business service and non-functional requirements",
          Data: "Data requirements",
          Integration: "Systems and integration context",
          Security: "Security, privacy, regulatory, and control requirements",
          Privacy: "Security, privacy, regulatory, and control requirements",
          "Regulatory or control":
            "Security, privacy, regulatory, and control requirements",
          Operational: "Business and functional requirements",
          Observability: "Business service and non-functional requirements",
          Accessibility: "Business service and non-functional requirements",
        };
  for (const requirement of normalized.requirements) {
    if (linkedRequirementIds.has(requirement.requirementId)) continue;
    const targetTitle = sectionTitleByCategory[requirement.category];
    const targetSection =
      (!downstreamDeliveryEnabled
        ? normalized.sections.find(
            (section) =>
              section.sectionId ===
              brdSectionIdByCategory[requirement.category],
          )
        : undefined) ??
      normalized.sections.find(
        (section) =>
          targetTitle &&
          section.title.trim().toLowerCase() === targetTitle.toLowerCase(),
      ) ??
      normalized.sections.find((section) =>
        section.title.toLowerCase().includes("requirements"),
      );
    if (targetSection) {
      targetSection.requirementIds.push(requirement.requirementId);
      linkedRequirementIds.add(requirement.requirementId);
    }
  }
  for (const objective of normalized.objectives)
    objective.sourceReferences = validSourceReferences(
      project,
      objective.sourceReferences,
    );
  for (const journey of normalized.userJourneys)
    journey.sourceReferences = validSourceReferences(
      project,
      journey.sourceReferences,
    );
  for (const dependency of normalized.dependencies)
    dependency.sourceReferences = validSourceReferences(
      project,
      dependency.sourceReferences,
    );
  for (const decision of normalized.decisions)
    decision.sourceReferences = validSourceReferences(
      project,
      decision.sourceReferences,
    );
  for (const requirement of normalized.requirements) {
    requirement.sourceReferences = validSourceReferences(
      project,
      requirement.sourceReferences,
    );
    requirement.dependencies = requirement.dependencies.filter((id) =>
      dependencyIds.has(id),
    );
    requirement.relatedRisks = requirement.relatedRisks.filter((id) =>
      riskIds.has(id),
    );
    requirement.openQuestions = requirement.openQuestions.filter((id) =>
      openQuestionIds.has(id),
    );
    if (!requirement.sourceReferences.length) requirement.inference = true;
    requirement.humanApprovalStatus = "Not approved";
  }
  for (const question of normalized.openQuestions) {
    question.affectedRequirementIds = question.affectedRequirementIds.filter(
      (id) => requirementIds.has(id),
    );
  }
  for (const section of normalized.sections) {
    if (section.status === "Approved") section.status = "Complete";
  }
  normalized.decisions = normalized.decisions.map((decision) => ({
    ...decision,
    status: "Proposed" as const,
    decidedBy: null,
    decidedAt: null,
  }));
  return PRDDocumentSchema.parse(normalized);
}

function selectedRevisionFindings(
  project: CanonicalProject,
  requestedIds: string[] | undefined,
): ReviewFinding[] {
  const requested = new Set(requestedIds ?? []);
  if (requested.size) {
    const known = new Set(
      project.reviewFindings.map((finding) => finding.findingId),
    );
    const unknown = [...requested].filter((findingId) => !known.has(findingId));
    if (unknown.length) {
      throw workflowConflict(
        "One or more selected review findings no longer exist.",
      );
    }
  }
  const selected = project.reviewFindings.filter(
    (finding) =>
      isEligibleForTargetedRevision(finding) &&
      (!requested.size || requested.has(finding.findingId)),
  );
  if (!selected.length) {
    throw workflowConflict(
      "These findings need a human decision and cannot be revised automatically.",
    );
  }
  return selected;
}

function changeCoversRequirement(
  change: TargetedRevisionResponse["changes"][number],
  requirementId: string,
  findingById: ReadonlyMap<string, ReviewFinding>,
): boolean {
  return (
    Object.hasOwn(change.requirementIdMapping, requirementId) ||
    Object.values(change.requirementIdMapping).some((mappedIds) =>
      mappedIds.includes(requirementId),
    ) ||
    change.findingIdsAddressed.some((findingId) =>
      findingById
        .get(findingId)
        ?.affectedRequirementIds.includes(requirementId),
    )
  );
}

function sectionKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function findingTargetsSection(
  finding: ReviewFinding,
  section: PRDSection,
): boolean {
  if (finding.affectedRequirementIds.length || !finding.affectedSection) {
    return false;
  }
  const targets = finding.affectedSection
    .split(";")
    .map(sectionKey)
    .filter(Boolean);
  return targets.some(
    (target) =>
      target === sectionKey(section.sectionId) ||
      target === sectionKey(section.title),
  );
}

function changeCoversSection(
  change: TargetedRevisionResponse["changes"][number],
  section: PRDSection,
  findingById: ReadonlyMap<string, ReviewFinding>,
): boolean {
  return change.findingIdsAddressed.some((findingId) => {
    const finding = findingById.get(findingId);
    return finding ? findingTargetsSection(finding, section) : false;
  });
}

function canonicalRevisionResponse(
  project: CanonicalProject,
  response: ModelTargetedRevisionResponse,
  callId: string,
): TargetedRevisionResponse {
  const changes = response.changes.map((change, index) => {
    const mappingEntries = change.requirementIdMapping.map(
      (mapping) =>
        [mapping.fromRequirementId, mapping.toRequirementIds] as const,
    );
    if (
      new Set(mappingEntries.map(([fromId]) => fromId)).size !==
      mappingEntries.length
    ) {
      throw new Error("The revision returned duplicate requirement mappings.");
    }
    return {
      ...change,
      changeId: `change-${callId}-${String(index + 1).padStart(3, "0")}`,
      requirementIdMapping: Object.fromEntries(mappingEntries),
    };
  });
  return {
    revisedPrd: PRDDocumentSchema.parse({
      ...response.revisedPrd,
      changeLog: [...(project.prd?.changeLog ?? []), ...changes],
    }),
    changes,
    unresolvedFindingIds: response.unresolvedFindingIds,
  };
}

function normalizeRevision(
  project: CanonicalProject,
  response: TargetedRevisionResponse,
  findings: ReviewFinding[],
  usage: ModelUsage,
): TargetedRevisionResponse {
  const previous = project.prd;
  if (!previous) throw new Error("A PRD is required for revision.");
  if (response.revisedPrd.language !== previous.language) {
    throw new Error("A targeted revision cannot change the document language.");
  }

  const selectedFindingIds = new Set(
    findings.map((finding) => finding.findingId),
  );
  const targetedRequirementIds = new Set(
    findings.flatMap((finding) => finding.affectedRequirementIds),
  );
  const targetedSectionIds = new Set(
    previous.sections
      .filter((section) =>
        findings.some((finding) => findingTargetsSection(finding, section)),
      )
      .map((section) => section.sectionId),
  );
  const findingById = new Map(
    findings.map((finding) => [finding.findingId, finding]),
  );
  const existingChangeIds = new Set(
    previous.changeLog.map((change) => change.changeId),
  );

  for (const change of response.changes) {
    if (
      existingChangeIds.has(change.changeId) ||
      !change.findingIdsAddressed.length ||
      change.findingIdsAddressed.some(
        (findingId) => !selectedFindingIds.has(findingId),
      )
    ) {
      throw new Error("The revision change log is outside the selected scope.");
    }
  }
  if (
    response.unresolvedFindingIds.some(
      (findingId) => !selectedFindingIds.has(findingId),
    )
  ) {
    throw new Error("The revision returned an unrelated unresolved finding.");
  }
  const accountedFindingIds = new Set([
    ...response.changes.flatMap((change) => change.findingIdsAddressed),
    ...response.unresolvedFindingIds,
  ]);
  if (findings.some((finding) => !accountedFindingIds.has(finding.findingId))) {
    throw new Error("The revision did not account for every selected finding.");
  }

  const candidatesById = new Map<
    string,
    typeof response.revisedPrd.requirements
  >();
  for (const requirement of response.revisedPrd.requirements) {
    const candidates = candidatesById.get(requirement.requirementId) ?? [];
    candidates.push(requirement);
    candidatesById.set(requirement.requirementId, candidates);
  }
  const changedRequirementIds = new Set<string>();
  const revisedRequirements = previous.requirements.map((requirement) => {
    if (!targetedRequirementIds.has(requirement.requirementId)) {
      return requirement;
    }
    const candidates = candidatesById.get(requirement.requirementId) ?? [];
    if (candidates.length > 1) {
      throw new Error("A targeted revision returned a duplicate requirement.");
    }
    const candidate = candidates[0];
    if (!candidate) return requirement;
    const sourceReferences = validSourceReferences(
      project,
      candidate.sourceReferences,
    );
    const normalizedCandidate = {
      ...candidate,
      sourceReferences,
      inference: candidate.inference || sourceReferences.length === 0,
      humanApprovalStatus: "Not approved" as const,
    };
    const changed =
      JSON.stringify(normalizedCandidate) !== JSON.stringify(requirement);
    if (
      changed &&
      !response.changes.some((change) =>
        changeCoversRequirement(change, requirement.requirementId, findingById),
      )
    ) {
      throw new Error("A material requirement change was not logged.");
    }
    if (changed) changedRequirementIds.add(requirement.requirementId);
    return changed ? normalizedCandidate : requirement;
  });
  const sectionCandidatesById = new Map<string, PRDSection[]>();
  for (const section of response.revisedPrd.sections) {
    const candidates = sectionCandidatesById.get(section.sectionId) ?? [];
    candidates.push(section);
    sectionCandidatesById.set(section.sectionId, candidates);
  }
  const changedSectionIds = new Set<string>();
  const revisedSections = previous.sections.map((section) => {
    if (!targetedSectionIds.has(section.sectionId)) return section;
    const candidates = sectionCandidatesById.get(section.sectionId) ?? [];
    if (candidates.length > 1) {
      throw new Error("A targeted revision returned a duplicate PRD section.");
    }
    const candidate = candidates[0];
    if (!candidate) return section;
    const normalizedCandidate = {
      ...section,
      content: candidate.content,
      status:
        candidate.status === "Approved"
          ? ("Complete" as const)
          : candidate.status,
      sourceReferences: validSourceReferences(
        project,
        candidate.sourceReferences,
      ),
    };
    const changed =
      JSON.stringify(normalizedCandidate) !== JSON.stringify(section);
    if (
      changed &&
      !response.changes.some((change) =>
        changeCoversSection(change, section, findingById),
      )
    ) {
      throw new Error("A material PRD section change was not logged.");
    }
    if (changed) changedSectionIds.add(section.sectionId);
    return changed ? normalizedCandidate : section;
  });
  for (const change of response.changes) {
    const changedIdsCovered = [...changedRequirementIds].filter(
      (requirementId) =>
        changeCoversRequirement(change, requirementId, findingById),
    );
    const changedSectionsCovered = [...changedSectionIds].filter(
      (sectionId) => {
        const section = previous.sections.find(
          (candidate) => candidate.sectionId === sectionId,
        );
        return section
          ? changeCoversSection(change, section, findingById)
          : false;
      },
    );
    if (!changedIdsCovered.length && !changedSectionsCovered.length) {
      throw new Error("A revision change-log entry has no material diff.");
    }
    for (const findingId of change.findingIdsAddressed) {
      const finding = findingById.get(findingId);
      const sectionCovered = finding
        ? changedSectionsCovered.some((sectionId) => {
            const section = previous.sections.find(
              (candidate) => candidate.sectionId === sectionId,
            );
            return section ? findingTargetsSection(finding, section) : false;
          })
        : false;
      if (
        !finding ||
        (!finding.affectedRequirementIds.some((requirementId) =>
          changedIdsCovered.includes(requirementId),
        ) &&
          !sectionCovered)
      ) {
        throw new Error("A revision claimed an unrelated finding resolution.");
      }
    }
  }

  const revisedPrd = PRDDocumentSchema.parse({
    ...structuredClone(previous),
    sections: revisedSections,
    requirements: revisedRequirements,
    status: "Human review required",
    approval: null,
    generatedBy: usage.model,
    promptVersion: usage.promptVersion,
    updatedAt: new Date().toISOString(),
    changeLog: structuredClone(previous.changeLog),
  });
  return TargetedRevisionResponseSchema.parse({
    revisedPrd,
    changes: response.changes,
    unresolvedFindingIds: response.unresolvedFindingIds,
  });
}

export async function runLiveModelAction(
  current: CanonicalProject,
  action: LiveModelAction,
  provider: ModelProvider,
  options: LiveModelActionOptions = {},
): Promise<CanonicalProject> {
  const project = structuredClone(current);
  const responseLanguage = OutputLanguageSchema.parse(
    options.responseLanguage ?? project.metadata.outputLanguage,
  );
  project.metadata.demoMode = false;
  assertActionState(project, action);
  if (action === "generate-prd") {
    refreshIntakeBlockers(project, responseLanguage);
    if (!intakeDraftAllowed(project))
      throw workflowConflict(
        "Resolve each intake blocker and open question, or record the applicable human drafting decision, before generating a draft.",
      );
  }

  if (action === "analyze-readiness") {
    project.stakeholderInputs = stakeholderChecklist(project);
    let result = await request(
      project,
      provider,
      "readiness",
      "readiness_analysis",
      ReadinessAnalysisSchema,
      undefined,
      undefined,
      responseLanguage,
    );
    const issues = readinessSemanticIssues(project, result.data);
    // A metadata-only repair cannot discard material questions to satisfy the bound.
    if (issues.questionLimit)
      throw safeApplicationError(result.usage, result.promptRecord);
    const rejectedCalls: Array<LiveModelCallError["rejectedCalls"][number]> =
      [];
    if (hasReadinessSemanticIssues(issues)) {
      const rejected = {
        usage: { ...result.usage, outcome: "Failure" as const },
        promptRecord: result.promptRecord,
      };
      let repairAttempt: typeof rejected | undefined;
      try {
        const evidenceCatalogue = buildReadinessEvidenceCatalogue(
          project,
          result.data,
        );
        const repair = await request(
          project,
          provider,
          "readiness",
          "readiness_evidence_repair_v2",
          readinessRepairSchema(evidenceCatalogue),
          undefined,
          {
            promptPath: READINESS_REPAIR_PROMPT,
            input: JSON.stringify({
              responseLanguage,
              projectId: project.metadata.projectId,
              questions: result.data.clarificationQuestions.map(
                (question, questionIndex) => ({
                  questionIndex,
                  question: question.question,
                  targetRole: question.targetRole,
                  purpose: question.purpose,
                  originalReferences: question.sourceReferences,
                  requiredQuotationChoices: requiredReadinessQuotationChoices(
                    project,
                    question,
                    evidenceCatalogue,
                  ),
                }),
              ),
              semanticIssueCounts: issues,
              evidenceCatalogue,
            }),
          },
          responseLanguage,
        );
        repairAttempt = {
          usage: { ...repair.usage, outcome: "Failure" },
          promptRecord: repair.promptRecord,
        };
        const repaired = applyReadinessMetadataRepair(
          project,
          result.data,
          repair.data,
          evidenceCatalogue,
        );
        result = { ...repair, data: repaired };
      } catch (error) {
        if (error instanceof LiveModelCallError)
          throw new LiveModelCallError(
            error.message,
            error.providerCode,
            error.usage,
            error.promptRecord,
            [rejected, ...error.rejectedCalls],
          );
        throw safeApplicationError(
          repairAttempt?.usage ?? rejected.usage,
          repairAttempt?.promptRecord ?? rejected.promptRecord,
          [rejected],
        );
      }
      // Only safe counts and IDs enter operational audit; exact outputs stay private.
      project.modelUsage.push(rejected.usage);
      project.auditEvents.push({
        eventId: `audit-${rejected.usage.callId}-semantic-rejected`,
        projectId: project.metadata.projectId,
        runId: rejected.usage.runId,
        previousState: null,
        newState: null,
        timestamp: new Date().toISOString(),
        actorType: "System",
        actorId: "readiness-semantic-boundary",
        reason:
          "Rejected readiness metadata before one bounded semantic repair.",
        relatedArtifactVersion: null,
        modelCallId: rejected.usage.callId,
        correlationId:
          options.correlationId ?? `${rejected.usage.callId}-repair`,
        metadata: { providerErrorCode: "MALFORMED_OUTPUT", ...issues },
      });
      // A later application failure still retains the first rejected call.
      rejectedCalls.push(rejected);
    }
    const readiness = structuredClone(result.data);
    readiness.projectId = project.metadata.projectId;
    readiness.clarificationQuestions = readiness.clarificationQuestions
      .sort(
        (left, right) =>
          readinessPriority[left.priority] - readinessPriority[right.priority],
      )
      .map((question) => {
        return {
          ...question,
          projectId: project.metadata.projectId,
          status: "Open" as const,
        };
      });
    project.modelUsage.push(result.usage);
    return applyValidatedOutput(
      result.usage,
      result.promptRecord,
      () => {
        if (
          hasReadinessSemanticIssues(
            readinessSemanticIssues(project, readiness),
          )
        )
          throw new Error("Readiness failed exact semantic validation.");
        return runDemoAction(project, action, {
          readiness,
          modelActorId: result.usage.model,
          modelCallId: result.usage.callId,
          correlationId: options.correlationId,
          responseLanguage,
        });
      },
      rejectedCalls,
    );
  }

  if (action === "generate-prd") {
    const evidenceCatalogue = buildAuthoredEvidenceCatalogue(project);
    const result = await request(
      project,
      provider,
      "authoring",
      "prd_document_evidence_v5",
      authoredEvidenceSchema(evidenceCatalogue),
      undefined,
      {
        promptPath: PROMPT_FILES.authoring,
        input: await authoredInput(
          project,
          "authoring",
          evidenceCatalogue,
          undefined,
          responseLanguage,
        ),
      },
      responseLanguage,
    );
    project.modelUsage.push(result.usage);
    return applyValidatedOutput(result.usage, result.promptRecord, () => {
      const expanded = expandAuthoredEvidence(
        project,
        result.data,
        evidenceCatalogue,
      );
      const prd = normalizePrd(
        project,
        expanded,
        result.usage.model,
        result.usage.promptVersion,
      );
      const applied = runDemoAction(project, action, {
        prd,
        modelActorId: result.usage.model,
        modelCallId: result.usage.callId,
        correlationId: options.correlationId,
        responseLanguage,
      });
      recordEvidenceTransformation(
        applied,
        result.usage,
        evidenceCatalogue,
        result.data,
        expanded,
      );
      return applied;
    });
  }

  if (action === "run-review") {
    const result = await request(
      project,
      provider,
      "review",
      "model_review",
      ModelReviewResponseSchema,
      undefined,
      undefined,
      responseLanguage,
    );
    const requirementIds = new Set(
      project.prd?.requirements.map(
        (requirement) => requirement.requirementId,
      ) ?? [],
    );
    const mappedFindings = result.data.findings.map((finding, index) => ({
      ...finding,
      findingId: `finding-review-${String(index + 1).padStart(3, "0")}-${result.usage.callId.slice(-8)}`,
      affectedRequirementIds: finding.affectedRequirementIds.filter(
        (requirementId) => requirementIds.has(requirementId),
      ),
      source: "Model review" as const,
      status: "Open" as const,
    }));
    const findings = downstreamDeliveryEnabled
      ? mappedFindings
      : [
          ...mappedFindings
            .filter((finding) => !finding.humanJudgmentRequired)
            .sort(
              (left, right) =>
                readinessPriority[left.severity] -
                readinessPriority[right.severity],
            )
            .slice(0, 2),
          ...mappedFindings
            .filter((finding) => finding.humanJudgmentRequired)
            .sort(
              (left, right) =>
                readinessPriority[left.severity] -
                readinessPriority[right.severity],
            )
            .slice(0, 1),
        ];
    const review = {
      ...structuredClone(result.data),
      findings,
    };
    project.modelUsage.push(result.usage);
    return applyValidatedOutput(result.usage, result.promptRecord, () => {
      return runDemoAction(project, action, {
        review,
        modelActorId: result.usage.model,
        modelCallId: result.usage.callId,
        correlationId: options.correlationId,
        responseLanguage,
      });
    });
  }

  if (action === "generate-jira") {
    const result = await request(
      project,
      provider,
      "jira",
      "jira_backlog",
      ModelJiraBacklogSchema,
    );
    project.modelUsage.push(result.usage);
    return applyValidatedOutput(result.usage, result.promptRecord, () => {
      const workItems = structuredClone(result.data.workItems);
      if (!workItems.some((item) => item.workType === "Epic")) {
        workItems[0]!.workType = "Epic";
        workItems[0]!.parentExternalId = null;
      }
      if (!workItems.some((item) => item.workType === "Story")) {
        const epicCount = Math.min(2, workItems.length - 1);
        for (const [index, item] of workItems.entries()) {
          item.workType = index < epicCount ? "Epic" : "Story";
          item.parentExternalId =
            index < epicCount ? null : workItems[index % epicCount]!.externalId;
        }
      }
      const epicIds = workItems
        .filter((item) => item.workType === "Epic")
        .map((item) => item.externalId);
      for (const [index, item] of workItems.entries()) {
        if (
          item.workType === "Story" &&
          !epicIds.includes(item.parentExternalId ?? "")
        ) {
          item.parentExternalId = epicIds[index % epicIds.length]!;
        }
      }
      const sourceIds = workItems.map((item) => item.externalId);
      if (new Set(sourceIds).size !== sourceIds.length) {
        throw new Error("The Jira backlog returned duplicate item IDs.");
      }
      const counters = new Map<string, number>();
      const canonicalIds = new Map<string, string>();
      for (const item of workItems) {
        const prefix = item.workType.toUpperCase();
        const count = (counters.get(prefix) ?? 0) + 1;
        counters.set(prefix, count);
        canonicalIds.set(
          item.externalId,
          `${prefix}-${String(count).padStart(3, "0")}`,
        );
      }
      const requirementIds = new Set(
        project.prd?.requirements.map(
          (requirement) => requirement.requirementId,
        ) ?? [],
      );
      project.jiraWorkItems = workItems
        .map((item) => ({
          ...item,
          externalId: canonicalIds.get(item.externalId)!,
          parentExternalId:
            item.workType === "Epic" || !item.parentExternalId
              ? null
              : (canonicalIds.get(item.parentExternalId) ?? null),
          labels: [
            ...new Set([
              "ai-generated",
              "human-review-required",
              ...item.labels,
            ]),
          ],
          sourceRequirementIds: item.sourceRequirementIds.filter(
            (requirementId) => requirementIds.has(requirementId),
          ),
          reviewStatus: "Draft" as const,
          humanApprovalStatus: "Not approved" as const,
          publicationStatus: "Not published" as const,
        }))
        .sort((left, right) =>
          left.workType === right.workType
            ? left.externalId.localeCompare(right.externalId)
            : left.workType === "Epic"
              ? -1
              : 1,
        );
      const timestamp = new Date().toISOString();
      project.auditEvents.push({
        eventId: `audit-jira-${result.usage.callId}`,
        projectId: project.metadata.projectId,
        runId: project.workflowRuns.at(-1)?.runId ?? "run-live",
        previousState: null,
        newState: null,
        timestamp,
        actorType: "Model",
        actorId: result.usage.model,
        reason:
          "Generated a structured draft Jira backlog with the live model.",
        relatedArtifactVersion: project.prd?.version ?? null,
        modelCallId: result.usage.callId,
        correlationId:
          options.correlationId ?? `${result.usage.callId}-jira-backlog`,
        metadata: { workItemCount: project.jiraWorkItems.length },
      });
      project.metadata.updatedAt = timestamp;
      return project;
    });
  }

  if ((project.workflowRuns.at(-1)?.revisionCount ?? 0) >= 2) {
    return runDemoAction(project, "revise-prd", {
      correlationId: options.correlationId,
      responseLanguage,
    });
  }
  const findings = selectedRevisionFindings(project, options.findingIds);
  const evidenceCatalogue = buildAuthoredEvidenceCatalogue(project);
  const revisionSchema = ModelTargetedRevisionResponseSchema.extend({
    revisedPrd: authoredEvidenceSchema(evidenceCatalogue),
  });
  assertAuthoredEnumBudget(revisionSchema);
  const result = await request(
    project,
    provider,
    "revision",
    "targeted_revision_evidence_v3",
    revisionSchema,
    findings,
    {
      promptPath: PROMPT_FILES.revision,
      input: await authoredInput(
        project,
        "revision",
        evidenceCatalogue,
        findings,
        responseLanguage,
      ),
    },
    responseLanguage,
  );
  try {
    project.modelUsage.push(result.usage);
    const expanded = expandAuthoredEvidence(
      project,
      result.data.revisedPrd,
      evidenceCatalogue,
    );
    const applied = runDemoAction(project, action, {
      revision: normalizeRevision(
        project,
        canonicalRevisionResponse(
          project,
          { ...result.data, revisedPrd: expanded },
          result.usage.callId,
        ),
        findings,
        result.usage,
      ),
      modelActorId: result.usage.model,
      modelCallId: result.usage.callId,
      correlationId: options.correlationId,
      responseLanguage,
    });
    recordEvidenceTransformation(
      applied,
      result.usage,
      evidenceCatalogue,
      result.data,
      expanded,
    );
    return applied;
  } catch {
    project.modelUsage[project.modelUsage.length - 1] = {
      ...result.usage,
      outcome: "Failure",
    };
    for (const finding of findings) finding.humanJudgmentRequired = true;
    if (project.prd) project.prd.status = "Human review required";
    const reason =
      "The live-model revision proposal failed the safe application checks. The PRD is unchanged and the selected findings were routed to human review.";
    const timestamp = new Date().toISOString();
    project.auditEvents.push({
      eventId: `audit-revision-failure-${result.usage.callId}`,
      projectId: project.metadata.projectId,
      runId: project.workflowRuns.at(-1)?.runId ?? "run-live",
      previousState: null,
      newState: null,
      timestamp,
      actorType: "Model",
      actorId: result.usage.model,
      reason,
      relatedArtifactVersion: project.prd?.version ?? null,
      modelCallId: result.usage.callId,
      correlationId:
        options.correlationId ?? `${result.usage.callId}-revision-failure`,
      metadata: { retryAvailable: false, humanReviewRequired: true },
    });
    project.metadata.updatedAt = timestamp;
    return runDemoAction(project, "request-human-review", {
      correlationId: options.correlationId,
      responseLanguage,
    });
  }
}
