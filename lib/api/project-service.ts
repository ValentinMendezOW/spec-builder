import { generateCanonicalExports } from "@/lib/exports";
import { payloadActor, type DecisionActor } from "@/lib/api/request-actor";
import {
  isRecordedMutation,
  mutationFingerprint,
  recordActionDecision,
} from "@/lib/workflow/action-decisions";
import { canResolveReviewBlocker, isActorRole } from "@/lib/bbva-roles";
import { ActorRoleSchema } from "@/lib/schemas";
import { randomUUID } from "node:crypto";
import { createDemoProject } from "@/fixtures/demo-project";
import {
  LiveModelCallError,
  OpenAIModelProvider,
  runLiveModelAction,
  type LiveModelAction,
  type ModelProvider,
} from "@/lib/ai";
import {
  deleteProject,
  getProject,
  persistProjectSnapshot,
} from "@/lib/db/projects";
import { convertPrdToJira } from "@/lib/jira";
import { assertDownstreamDeliveryEnabled } from "@/lib/product-scope";
import {
  type CanonicalProject,
  type SectionQualityScore,
  CanonicalProjectSchema,
  SectionQualityScoreSchema,
} from "@/lib/schemas";
import {
  calculateQualityReport,
  validateCanonicalProject,
} from "@/lib/validation";
import {
  type DemoAction,
  type DemoActionInput,
  isEligibleForTargetedRevision,
  runDemoAction,
  transitionWorkflow,
} from "@/lib/workflow";

import { startNewVersion } from "@/lib/workflow/start-new-version";
import { setDocumentLanguage } from "@/lib/workflow/document-language";
import { isPreparedBrdExample } from "@/lib/workflow/prepared-brd-example";
import { nextDraftVersion } from "@/lib/workflow/artifact-versions";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import {
  ClarificationPayloadSchema,
  OperationLanguagePayloadSchema,
} from "@/lib/api/intake-payloads";
import { PrdEditPayloadSchema } from "@/lib/api/prd-edit-schema";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import { calculateSectionQuality } from "@/lib/validation/section-quality";
import {
  recordIntakeDraftOverride,
  refreshIntakeBlockers,
  resolveIntakeBlocker,
} from "@/lib/workflow/intake-blockers";
import {
  recordDraftFeedback,
  saveStakeholderInput,
} from "@/lib/workflow/intake-mutations";
import { projectWorkspace } from "@/lib/ux/workspace";
import { modelRuntimeStatus } from "@/lib/ai/runtime-status";

const actionMap: Record<
  string,
  | DemoAction
  | "manual-edit"
  | "generate-jira"
  | "override"
  | "reset"
  | "save-stakeholder"
  | "record-feedback"
  | "start-version"
  | "resolve-intake-blocker"
  | "set-document-language"
> = {
  SET_DOCUMENT_LANGUAGE: "set-document-language",
  RESOLVE_INTAKE_BLOCKER: "resolve-intake-blocker",
  SAVE_STAKEHOLDER: "save-stakeholder",
  RECORD_FEEDBACK: "record-feedback",
  START_NEW_VERSION: "start-version",
  RUN_READINESS: "analyze-readiness",
  ANSWER_CLARIFICATION: "answer-clarification",
  GENERATE_PRD: "generate-prd",
  RUN_VALIDATION: "run-validation",
  RUN_REVIEW: "run-review",
  APPLY_REVISION: "revise-prd",
  REQUEST_HUMAN_REVIEW: "request-human-review",
  SAVE_PRD: "manual-edit",
  APPROVE_PRD: "approve-prd",
  GENERATE_JIRA: "generate-jira",
  EXPORT: "export",
  JIRA_DRY_RUN: "jira-dry-run",
  OVERRIDE_BLOCKER: "override",
  RESET_DEMO: "reset",
};

const requirementAliases: Record<string, string> = {
  "REQ-CNS-001": "REQ-FUN-001",
  "REQ-CNS-002": "REQ-DAT-002",
  "REQ-CNS-003": "REQ-FUN-002",
  "REQ-NFR-004": "REQ-NFR-001",
};

export type ProjectActionOptions = {
  actor?: DecisionActor;
  demoMode?: boolean;
  modelProvider?: ModelProvider;
  correlationId?: string;
};

const liveModelActions = new Set<LiveModelAction>([
  "analyze-readiness",
  "generate-prd",
  "run-review",
  "revise-prd",
  "generate-jira",
]);
const activeProjectMutations = new Set<string>();

function runtimeDemoMode(): boolean {
  return process.env.DEMO_MODE !== "false";
}

function resetProject(demoMode: boolean, projectId?: string): CanonicalProject {
  const project = createDemoProject();
  if (projectId && projectId !== project.metadata.projectId) {
    // Database-global source/chunk identities must stay isolated from other workspaces.
    project.metadata.projectId = projectId;
    for (const source of project.sources) {
      source.projectId = projectId;
      source.documentId = `src-demo-reset-${randomUUID()}`;
      for (const chunk of source.chunks) {
        chunk.documentId = source.documentId;
        chunk.chunkId = `chunk-demo-reset-${randomUUID()}`;
      }
    }
  }
  project.metadata.demoMode = demoMode;
  const now = new Date().toISOString();
  const runId = `run-${randomUUID()}`;
  project.metadata.updatedAt = now;
  project.readiness = null;
  project.clarificationQuestions = [];
  project.clarificationAnswers = [];
  project.stakeholderInputs = [];
  project.draftFeedback = [];
  project.intakeConsistency = null;
  project.intakeBlockers = [];
  project.intakeDraftOverride = null;
  project.intakeArchives = [];
  project.prd = null;
  project.prdVersions = [];
  project.reviewFindings = [];
  project.qualityReport = null;
  project.jiraWorkItems = [];
  project.approvals = [];
  project.modelUsage = [];
  project.workflowRuns = [
    {
      runId,
      projectId: project.metadata.projectId,
      state: "SOURCES_INGESTED",
      startedAt: now,
      completedAt: null,
      revisionCount: 0,
      blockedReason: null,
      transitions: [],
    },
  ];
  project.auditEvents = [
    {
      eventId: `audit-${randomUUID()}`,
      projectId: project.metadata.projectId,
      runId,
      previousState: null,
      newState: "SOURCES_INGESTED",
      timestamp: now,
      actorType: "System",
      actorId: "specbuilder-reset",
      reason: "Reset the project while preserving the source catalogue.",
      relatedArtifactVersion: null,
      modelCallId: null,
      correlationId: `${runId}-reset`,
      metadata: { demoMode },
    },
  ];
  return CanonicalProjectSchema.parse(project);
}

export function recordModelFailure(
  project: CanonicalProject,
  error: LiveModelCallError,
  requestCorrelationId?: string,
): void {
  const run = project.workflowRuns.at(-1);
  const calls = [
    ...error.rejectedCalls,
    { usage: error.usage, promptRecord: error.promptRecord },
  ];
  for (const [index, call] of calls.entries()) {
    if (
      call.promptRecord &&
      !project.promptVersions.some(
        (record) => record.promptId === call.promptRecord?.promptId,
      )
    )
      project.promptVersions.push(call.promptRecord);
    if (!project.modelUsage.some((usage) => usage.callId === call.usage.callId))
      project.modelUsage.push(call.usage);
    const eventId = `audit-${call.usage.callId}-failed`;
    if (!run || project.auditEvents.some((event) => event.eventId === eventId))
      continue;
    project.auditEvents.push({
      eventId,
      projectId: project.metadata.projectId,
      runId: run.runId,
      previousState: null,
      newState: null,
      timestamp: new Date(
        Math.max(
          Date.now(),
          Date.parse(project.auditEvents.at(-1)?.timestamp ?? "") + 1 || 0,
        ),
      ).toISOString(),
      actorType: "System",
      actorId: "openai-provider-boundary",
      reason:
        index < calls.length - 1
          ? "Rejected readiness metadata before one bounded semantic repair."
          : error.message,
      relatedArtifactVersion: project.prd?.version ?? null,
      modelCallId: call.usage.callId,
      correlationId:
        requestCorrelationId ?? `${run.runId}-${call.usage.callId}-failed`,
      metadata: {
        providerErrorCode:
          index < calls.length - 1 ? "MALFORMED_OUTPUT" : error.providerCode,
      },
    });
  }
}

function generateJiraDraft(
  project: CanonicalProject,
  requestCorrelationId?: string,
): CanonicalProject {
  const state = project.workflowRuns.at(-1)?.state;
  if (
    hasCompleteJiraBacklog(project) &&
    (state === "APPROVED" || state === "EXPORTED" || state === "JIRA_DRY_RUN")
  ) {
    return CanonicalProjectSchema.parse(project);
  }
  if (state !== "APPROVED" && state !== "EXPORTED") {
    throw requestError(
      "Generate a Jira backlog only from an approved or exported PRD before any dry run.",
      "CONFLICT",
    );
  }
  if (!project.prd) {
    throw requestError("An approved PRD is required.", "FORBIDDEN");
  }
  const next = structuredClone(project);
  const approvedPrd = next.prd;
  if (!approvedPrd) {
    throw requestError("An approved PRD is required.", "FORBIDDEN");
  }
  next.jiraWorkItems = convertPrdToJira(approvedPrd, {
    requireApprovedPrd: true,
  });
  const run = next.workflowRuns.at(-1);
  if (run) {
    const timestamp = new Date(
      Math.max(
        Date.now(),
        Date.parse(next.auditEvents.at(-1)?.timestamp ?? "") + 1 || 0,
      ),
    ).toISOString();
    const eventId = `audit-jira-draft-${randomUUID()}`;
    next.auditEvents.push({
      eventId,
      projectId: next.metadata.projectId,
      runId: run.runId,
      previousState: null,
      newState: null,
      timestamp,
      actorType: "System",
      actorId: "canonical-prd-jira-converter",
      reason:
        "Generated a deterministic draft Jira backlog from the approved canonical PRD.",
      relatedArtifactVersion: approvedPrd.version,
      modelCallId: null,
      correlationId: requestCorrelationId ?? eventId,
      metadata: { workItemCount: next.jiraWorkItems.length },
    });
    next.metadata.updatedAt = timestamp;
  }
  return CanonicalProjectSchema.parse(next);
}

function hasCompleteJiraBacklog(project: CanonicalProject): boolean {
  return (
    project.jiraWorkItems.some((item) => item.workType === "Epic") &&
    project.jiraWorkItems.some((item) => item.workType === "Story")
  );
}

function requestError(
  message: string,
  code: "CONFLICT" | "NOT_FOUND" | "FORBIDDEN" = "CONFLICT",
): Error {
  return Object.assign(new Error(message), { code });
}

function runActionSafely(
  project: CanonicalProject,
  action: DemoAction,
  payload: Parameters<typeof runDemoAction>[2] = {},
): CanonicalProject {
  try {
    return runDemoAction(project, action, payload);
  } catch (error) {
    if (
      (error as { name?: string }).name === "InvalidWorkflowTransitionError" ||
      (error as { code?: string }).code === "FORBIDDEN"
    )
      throw error;
    if (error instanceof Error)
      throw Object.assign(error, { code: "CONFLICT" });
    throw error;
  }
}

/** Reuse existing state-graph paths for a new assessment of an unapproved draft. */
function prepareForQualityReview(
  project: CanonicalProject,
  requestCorrelationId?: string,
): CanonicalProject {
  const run = project.workflowRuns.at(-1);
  if (!project.prd)
    throw requestError(
      "Generate a document before running its quality review.",
    );
  if (project.prd.status === "Approved" || project.prd.approval)
    throw requestError(
      "Approved documents are locked. Start a new version before requesting another quality review.",
    );
  if (
    !run ||
    ![
      "GENERATED",
      "DETERMINISTIC_VALIDATION",
      "HUMAN_REVIEW",
      "REVISION_REQUIRED",
      "FINAL_VALIDATION",
      "BLOCKED",
    ].includes(run.state)
  )
    throw requestError(
      "Wait for the active operation to finish before requesting a quality review of an unapproved draft.",
    );
  let prepared = project;
  if (
    [
      "HUMAN_REVIEW",
      "REVISION_REQUIRED",
      "FINAL_VALIDATION",
      "BLOCKED",
    ].includes(run.state)
  ) {
    prepared = structuredClone(project);
    const timestamp = new Date(
      Math.max(
        Date.now(),
        Date.parse(prepared.metadata.updatedAt) + 1,
        Date.parse(prepared.auditEvents.at(-1)?.timestamp ?? "") + 1 || 0,
      ),
    ).toISOString();
    const transition = transitionWorkflow(prepared.workflowRuns.at(-1)!, {
      newState: "GENERATED",
      timestamp,
      actorType: "System",
      actorId: "specbuilder-quality-review",
      reason:
        "Prepared the existing unapproved document for a fresh quality assessment; document content, human decisions and approval restrictions are unchanged.",
      relatedArtifactVersion: prepared.prd!.version,
      correlationId: requestCorrelationId ?? `corr-review-${randomUUID()}`,
    });
    prepared.workflowRuns[prepared.workflowRuns.length - 1] = transition.run;
    prepared.auditEvents.push(transition.auditEvent);
    prepared.metadata.updatedAt = timestamp;
  }
  return prepared.workflowRuns.at(-1)?.state === "GENERATED"
    ? runActionSafely(prepared, "run-validation", {
        correlationId: requestCorrelationId,
      })
    : prepared;
}

function manualEdit(
  project: CanonicalProject,
  payload: Record<string, unknown>,
): CanonicalProject {
  payload = PrdEditPayloadSchema.parse(payload);
  const actorId =
    typeof payload.actorId === "string" ? payload.actorId : "local-user";
  const actorDisplayName =
    typeof payload.actorDisplayName === "string"
      ? payload.actorDisplayName
      : "Product Owner";
  const next = structuredClone(project);
  if (!next.prd)
    throw requestError("A generated PRD is required before editing.");
  if (next.prd.status === "Approved" || next.prd.approval) {
    throw requestError(
      "This PRD version is already approved and locked. Start a new review cycle before editing.",
      "CONFLICT",
    );
  }
  const requestedRequirement =
    typeof payload.requirementId === "string" ? payload.requirementId : "";
  const requestedSection =
    typeof payload.sectionId === "string" ? payload.sectionId : "";
  if (Boolean(requestedRequirement) === Boolean(requestedSection)) {
    throw requestError(
      "Choose exactly one PRD requirement or section to edit.",
    );
  }
  const changeReason =
    typeof payload.changeReason === "string"
      ? payload.changeReason
      : "Manual review edit";
  let before: string;
  let after: string;
  let requirementIdMapping: Record<string, string[]> = {};
  let editedArtifactId: string;
  let editedRequirementId: string | null = null;
  let editedSectionTitle: string | null = null;
  if (requestedRequirement) {
    const requirementId =
      requirementAliases[requestedRequirement] ?? requestedRequirement;
    const requirement = next.prd.requirements.find(
      (candidate) => candidate.requirementId === requirementId,
    );
    if (!requirement) {
      throw requestError(
        `Requirement ${requestedRequirement} was not found.`,
        "NOT_FOUND",
      );
    }
    const sourceChunkId =
      typeof payload.sourceChunkId === "string"
        ? payload.sourceChunkId.trim()
        : "";
    if (sourceChunkId) {
      const source = next.sources.find(
        (candidate) =>
          candidate.included &&
          candidate.chunks.some((chunk) => chunk.chunkId === sourceChunkId),
      );
      const chunk = source?.chunks.find(
        (candidate) => candidate.chunkId === sourceChunkId,
      );
      if (!source || !chunk) {
        throw requestError(
          "Choose an existing chunk from an included source.",
          "NOT_FOUND",
        );
      }
      if (
        requirement.sourceReferences.some(
          (reference) => reference.chunkId === sourceChunkId,
        )
      ) {
        throw requestError("That source is already linked to the requirement.");
      }
      before = requirement.sourceReferences.length
        ? requirement.sourceReferences
            .map((reference) => reference.chunkId)
            .join(", ")
        : "No source linked";
      after = sourceChunkId;
      requirement.sourceReferences.push({
        documentId: source.documentId,
        chunkId: chunk.chunkId,
        pageNumber: chunk.pageNumber,
        sectionHeading: chunk.sectionHeading,
        shortEvidenceSnippet: chunk.shortPreview,
        sourceAuthority: source.authority,
      });
    } else {
      const description =
        typeof payload.description === "string"
          ? payload.description.trim()
          : "";
      if (!description) {
        throw requestError("A non-empty requirement statement is required.");
      }
      before = requirement.requirementStatement;
      after = description;
      requirement.requirementStatement = description;
    }
    requirement.reviewStatus = "Reviewed";
    requirementIdMapping = { [requirementId]: [requirementId] };
    editedArtifactId = requirementId;
    editedRequirementId = requirementId;
  } else {
    const section = next.prd.sections.find(
      (candidate) => candidate.sectionId === requestedSection,
    );
    if (!section) {
      throw requestError(
        `PRD section ${requestedSection} was not found.`,
        "NOT_FOUND",
      );
    }
    const content =
      typeof payload.content === "string" ? payload.content.trim() : "";
    if (!content)
      throw requestError("Non-empty PRD section content is required.");
    before = section.content;
    after = content;
    section.content = content;
    section.status = "Complete";
    editedArtifactId = section.sectionId;
    editedSectionTitle = section.title;
  }
  if (before === after) {
    throw requestError("The manual edit must change the PRD content.");
  }
  const timestamp = new Date().toISOString();
  const version = nextDraftVersion(next);
  next.prd.version = version;
  next.prd.updatedAt = timestamp;
  const findingIdsAddressed = next.reviewFindings
    .filter(
      (finding) =>
        finding.status === "Open" &&
        ((editedRequirementId !== null &&
          finding.affectedRequirementIds.includes(editedRequirementId)) ||
          (editedSectionTitle !== null &&
            finding.affectedSection?.split(";").some((target) => {
              const normalized = target.trim().toLowerCase();
              return (
                normalized === editedSectionTitle.toLowerCase() ||
                normalized === editedArtifactId.toLowerCase()
              );
            }))),
    )
    .map((finding) => finding.findingId);
  for (const finding of next.reviewFindings) {
    if (findingIdsAddressed.includes(finding.findingId)) {
      finding.status = "Resolved";
    }
  }
  next.prd.changeLog.push({
    changeId: `change-${randomUUID()}`,
    before,
    after,
    reason: changeReason,
    findingIdsAddressed,
    requirementIdMapping,
  });
  const deterministicFindings = validateCanonicalProject(next);
  next.reviewFindings = [
    ...next.reviewFindings.filter(
      (finding) => finding.source !== "Deterministic",
    ),
    ...deterministicFindings,
  ];
  next.qualityReport = calculateQualityReport(next, next.reviewFindings);
  const currentRun = next.workflowRuns.at(-1);
  if (
    currentRun &&
    ["REVISION_REQUIRED", "HUMAN_REVIEW"].includes(currentRun.state)
  ) {
    const nextState = next.reviewFindings.some(isEligibleForTargetedRevision)
      ? "REVISION_REQUIRED"
      : "HUMAN_REVIEW";
    if (currentRun.state !== nextState) {
      const transition = transitionWorkflow(currentRun, {
        newState: nextState,
        timestamp,
        actorType: "Human",
        actorId,
        reason:
          nextState === "HUMAN_REVIEW"
            ? "The manual PRD edit resolved the actionable QA finding."
            : "The manual PRD edit is saved; additional QA remediation remains.",
        correlationId: `corr-manual-edit-${randomUUID()}`,
      });
      transition.auditEvent.metadata.actorDisplayName = actorDisplayName;
      next.workflowRuns[next.workflowRuns.length - 1] = transition.run;
      next.auditEvents.push(transition.auditEvent);
    }
  }
  next.prdVersions.push({
    versionId: `prd-version-${version}-${randomUUID()}`,
    projectId: next.metadata.projectId,
    version,
    timestamp,
    actor: actorDisplayName,
    changeReason,
    promptVersion: null,
    model: null,
    relatedRunId: next.workflowRuns.at(-1)?.runId ?? "run-manual",
    previousVersionId: next.prdVersions.at(-1)?.versionId ?? null,
    snapshot: structuredClone(next.prd),
  });
  next.auditEvents.push({
    eventId: `audit-manual-edit-${randomUUID()}`,
    projectId: next.metadata.projectId,
    runId: next.workflowRuns.at(-1)?.runId ?? "run-manual",
    previousState: null,
    newState: null,
    timestamp,
    actorType: "Human",
    actorId,
    reason: `${changeReason}: ${editedArtifactId}`,
    relatedArtifactVersion: version,
    modelCallId: null,
    correlationId: `corr-manual-edit-${randomUUID()}`,
    metadata: { editedArtifactId, actorDisplayName },
  });
  if (next.qualityReport) next.qualityReport.generatedAt = timestamp;
  next.metadata.updatedAt = timestamp;
  return CanonicalProjectSchema.parse(next);
}

function overrideBlocker(
  project: CanonicalProject,
  payload: Record<string, unknown>,
  correlationId = `corr-${randomUUID()}`,
): CanonicalProject {
  const rationale =
    typeof payload.rationale === "string" ? payload.rationale.trim() : "";
  if (!rationale)
    throw requestError("A blocker override requires a rationale.");
  const state = project.workflowRuns.at(-1)?.state;
  if (!project.prd) {
    if (state !== "BLOCKED")
      throw requestError("Only a blocked workflow can be overridden.");
    const next = structuredClone(project);
    const run = next.workflowRuns.at(-1)!;
    const timestamp = new Date().toISOString();
    const actorId =
      typeof payload.actorId === "string" ? payload.actorId : "local-user";
    const actorDisplayName =
      typeof payload.actorDisplayName === "string"
        ? payload.actorDisplayName
        : "Product Owner";
    recordIntakeDraftOverride(
      next,
      rationale,
      actorId,
      actorDisplayName,
      timestamp,
    );
    const transition = transitionWorkflow(run, {
      newState: "READY_TO_GENERATE",
      timestamp,
      actorType: "Human",
      actorId,
      reason:
        "A human explicitly authorized drafting with the listed intake blockers still unresolved; final sign-off and export remain gated.",
      correlationId,
    });
    next.workflowRuns[next.workflowRuns.length - 1] = transition.run;
    next.auditEvents.push(transition.auditEvent);
    transition.auditEvent.metadata = {
      actorDisplayName,
      overrideId: next.intakeDraftOverride?.overrideId ?? null,
      blockerCount: next.intakeDraftOverride?.blockerIds.length ?? 0,
    };
    next.metadata.updatedAt = timestamp;
    return CanonicalProjectSchema.parse(next);
  }
  if (
    state !== "BLOCKED" &&
    state !== "HUMAN_REVIEW" &&
    state !== "REVISION_REQUIRED"
  ) {
    throw requestError(
      "A review finding can be overridden only during revision or human review.",
    );
  }
  const requestedFindingIds = new Set(
    Array.isArray(payload.findingIds)
      ? payload.findingIds.filter(
          (findingId): findingId is string => typeof findingId === "string",
        )
      : typeof payload.findingId === "string"
        ? [payload.findingId]
        : [],
  );
  const next = structuredClone(project);
  const prd = next.prd;
  if (!prd) throw requestError("A PRD is required for a review override.");
  const findings = next.reviewFindings.filter((candidate) =>
    requestedFindingIds.has(candidate.findingId),
  );
  if (
    !requestedFindingIds.size ||
    findings.length !== requestedFindingIds.size
  ) {
    throw requestError(
      "Choose one or more existing review findings to override.",
    );
  }
  if (
    findings.some(
      (finding) => finding.status !== "Open" || !finding.humanJudgmentRequired,
    )
  ) {
    throw requestError(
      "Only open findings assigned to human judgment can be confirmed here.",
    );
  }
  const actorId =
    typeof payload.actorId === "string" ? payload.actorId : "local-user";
  const actorDisplayName =
    typeof payload.actorDisplayName === "string"
      ? payload.actorDisplayName
      : "Product Owner";
  const persona =
    payload.actorRole !== undefined
      ? ActorRoleSchema.parse(payload.actorRole)
      : isActorRole(actorDisplayName)
        ? actorDisplayName
        : "Product Owner";
  if (!canResolveReviewBlocker(persona))
    throw requestError(
      "This role cannot override a review blocker. Select an accountable review role.",
      "FORBIDDEN",
    );
  const timestampMs = Math.max(
    Date.now(),
    Date.parse(next.metadata.updatedAt) + 1,
    ...next.intakeBlockers.flatMap((blocker) =>
      blocker.resolutions.map(
        (resolution) => Date.parse(resolution.resolvedAt) + 1,
      ),
    ),
    Date.parse(next.auditEvents.at(-1)?.timestamp ?? "") + 1 || 0,
  );
  const auditRationale = rationale.slice(0, 1_500);
  for (const [index, finding] of findings.entries()) {
    const decisionTimestamp = new Date(timestampMs + index).toISOString();
    finding.status = "Overridden";
    next.approvals.push({
      approvalId: `approval-override-${randomUUID()}`,
      projectId: next.metadata.projectId,
      artifactType: "Blocker override",
      artifactId: finding.findingId,
      status: "Overridden",
      actorType: "Human",
      actorId,
      actorDisplayName,
      persona,
      rationale,
      approvedAt: decisionTimestamp,
    });
  }
  const timestamp = new Date(
    timestampMs + (state === "BLOCKED" ? findings.length : findings.length - 1),
  ).toISOString();
  const run = next.workflowRuns.at(-1)!;
  if (state === "BLOCKED") {
    const transition = transitionWorkflow(run, {
      newState: "HUMAN_REVIEW",
      timestamp,
      actorType: "Human",
      actorId,
      reason: `Human overrode ${findings.length} Critical finding${findings.length === 1 ? "" : "s"}: ${auditRationale}`,
      relatedArtifactVersion: prd.version,
      correlationId,
    });
    next.workflowRuns[next.workflowRuns.length - 1] = transition.run;
    next.auditEvents.push(transition.auditEvent);
  } else {
    next.auditEvents.push(
      ...findings.map((finding, index) => ({
        eventId: `audit-override-${randomUUID()}`,
        projectId: next.metadata.projectId,
        runId: run.runId,
        previousState: null,
        newState: null,
        timestamp: new Date(timestampMs + index).toISOString(),
        actorType: "Human" as const,
        actorId,
        reason: `Human overrode Critical finding ${finding.findingId}: ${auditRationale}`,
        relatedArtifactVersion: prd.version,
        modelCallId: null,
        correlationId,
        metadata: { findingId: finding.findingId },
      })),
    );
  }
  next.qualityReport = calculateQualityReport(next, next.reviewFindings);
  next.metadata.updatedAt = timestamp;
  return CanonicalProjectSchema.parse(next);
}

export function publicProject(
  project: CanonicalProject,
): CanonicalProject & { draftSectionScores: SectionQualityScore[] } & Record<
    string,
    unknown
  > {
  project = CanonicalProjectSchema.parse(structuredClone(project));
  refreshIntakeBlockers(project);
  const state = project.workflowRuns.at(-1)?.state ?? "DRAFT_INTAKE";
  const demoMode = isPreparedBrdExample(project) || runtimeDemoMode();
  const draftSectionScores = SectionQualityScoreSchema.array().parse(
    calculateSectionQuality(project),
  );
  return {
    ...project,
    runtime: modelRuntimeStatus(),
    draftSectionScores,
    workspace: projectWorkspace(project),
    currentExportApproval: evaluateCanonicalExportApproval(project),
    qualityReport: project.qualityReport
      ? {
          ...project.qualityReport,
          sectionScores: draftSectionScores,
        }
      : null,
    metadata: { ...project.metadata, demoMode },
    id: project.metadata.projectId,
    projectId: project.metadata.projectId,
    state,
    workflowState: state,
    mode: demoMode ? "Demo mode" : "Live-model mode",
    approvalStatus: project.prd?.status === "Approved" ? "Approved" : "Draft",
  };
}

async function executeProjectActionUnlocked(
  identifier: string,
  action: string,
  payload: Record<string, unknown> = {},
  options: ProjectActionOptions = {},
): Promise<CanonicalProject> {
  const configuredDemoMode = options.demoMode ?? runtimeDemoMode();
  const mapped = actionMap[action] ?? (action as DemoAction);
  if (
    (mapped === "reset" || payload.demoFixture === true) &&
    process.env.DEMO_MODE !== "true"
  ) {
    throw requestError(
      "Demo shortcuts require DEMO_MODE=true on the server.",
      "FORBIDDEN",
    );
  }
  if (mapped === "generate-jira" || mapped === "jira-dry-run") {
    assertDownstreamDeliveryEnabled();
  }
  if (mapped === "reset") {
    const existing = await getProject(identifier);
    const reset = resetProject(true, existing.metadata.projectId);
    reset.metadata.outputLanguage = existing.metadata.outputLanguage;
    reset.auditEvents.push({
      eventId: `audit-demo-reset-${randomUUID()}`,
      projectId: reset.metadata.projectId,
      runId: reset.workflowRuns.at(-1)!.runId,
      previousState: null,
      newState: null,
      timestamp: new Date().toISOString(),
      actorType: "Human",
      actorId: "local-user",
      reason:
        "Demo example explicitly reset to the initial source-review state. No approval was granted.",
      relatedArtifactVersion: null,
      modelCallId: null,
      correlationId: options.correlationId ?? `corr-${randomUUID()}`,
      metadata: {
        demoFixture: true,
        previousProjectId: existing.metadata.projectId,
      },
    });
    await deleteProject(identifier);
    return persistProjectSnapshot(
      reset,
      identifier === "demo" ||
        existing.metadata.projectId === createDemoProject().metadata.projectId
        ? "demo"
        : undefined,
    );
  }
  let current = await getProject(identifier);
  if (mapped === "manual-edit") PrdEditPayloadSchema.parse(payload);
  const before = structuredClone(current);
  const actor = options.actor ?? payloadActor(payload);
  const requestId = options.correlationId ?? `corr-${randomUUID()}`;
  const fingerprint = mutationFingerprint(mapped, payload, actor);
  if (isRecordedMutation(before, requestId, fingerprint, mapped)) return before;
  options = { ...options, correlationId: requestId };
  const originalPayload = payload;
  payload = { ...payload };
  delete payload.proposalEventId;
  // Inject only fields supported by each established payload contract.
  if (
    [
      "manual-edit",
      "override",
      "answer-clarification",
      "resolve-intake-blocker",
      "approve-prd",
    ].includes(mapped)
  ) {
    payload = {
      ...payload,
      actorId: actor.actorId ?? "unrecorded",
      actorDisplayName: actor.actorDisplayName ?? "Not recorded",
    };
    if (["override", "approve-prd"].includes(mapped) && actor.actorRole)
      payload.actorRole = actor.actorRole;
  } else if (
    ["start-version", "set-document-language", "record-feedback"].includes(
      mapped,
    )
  ) {
    payload = {
      ...payload,
      actorDisplayName: actor.actorDisplayName ?? "Not recorded",
    };
  }
  const initialAuditCount = current.auditEvents.length;
  const demoMode = isPreparedBrdExample(current) || configuredDemoMode;
  const responseLanguage =
    OperationLanguagePayloadSchema.shape.responseLanguage.parse(
      payload.responseLanguage,
    );
  current.metadata.demoMode = demoMode;
  refreshIntakeBlockers(current, responseLanguage);
  if (
    mapped === "generate-prd" &&
    current.stakeholderInputs.length &&
    !current.prd
  ) {
    try {
      current = await checkIntakeConsistency(
        current,
        demoMode
          ? undefined
          : (options.modelProvider ?? OpenAIModelProvider.fromEnv()),
        options.correlationId,
        responseLanguage,
      );
    } catch (error) {
      if (error instanceof LiveModelCallError) {
        recordModelFailure(current, error, options.correlationId);
        current = recordActionDecision(
          before,
          current,
          mapped,
          payload,
          requestId,
          actor,
          fingerprint,
        );
        current.auditEvents.at(-1)!.metadata.requestOutcome = "failed";
        await persistProjectSnapshot(
          current,
          identifier === "demo" ? "demo" : undefined,
          { before },
        );
      }
      throw error;
    }
    if (
      ["CLARIFICATION_REQUIRED", "BLOCKED"].includes(
        current.workflowRuns.at(-1)?.state ?? "",
      )
    )
      return persistProjectSnapshot(
        recordActionDecision(
          before,
          current,
          mapped,
          payload,
          requestId,
          actor,
          fingerprint,
        ),
        identifier === "demo" ? "demo" : undefined,
        { before },
      );
  }
  let next: CanonicalProject;
  if (mapped === "set-document-language")
    next = setDocumentLanguage(current, payload, options.correlationId);
  else if (mapped === "start-version")
    next = startNewVersion(current, payload, options.correlationId);
  else if (mapped === "resolve-intake-blocker")
    next = resolveIntakeBlocker(current, payload, options.correlationId);
  else if (mapped === "save-stakeholder")
    next = saveStakeholderInput(current, payload, options.correlationId);
  else if (mapped === "record-feedback")
    next = recordDraftFeedback(current, payload, options.correlationId);
  else if (mapped === "manual-edit") next = manualEdit(current, payload);
  else if (mapped === "override")
    next = overrideBlocker(current, payload, options.correlationId);
  else if (
    mapped === "generate-jira" &&
    hasCompleteJiraBacklog(current) &&
    ["APPROVED", "EXPORTED", "JIRA_DRY_RUN"].includes(
      current.workflowRuns.at(-1)?.state ?? "",
    )
  ) {
    next = current;
  } else if (mapped === "generate-jira" && demoMode) {
    if (current.prd?.status !== "Approved")
      throw requestError(
        "Approve the canonical PRD before generating a Jira backlog.",
        "FORBIDDEN",
      );
    next = generateJiraDraft(current, options.correlationId);
  } else {
    if (
      mapped === "approve-prd" &&
      (typeof payload.version !== "string" ||
        payload.version !== current.prd?.version)
    ) {
      throw requestError(
        "The reviewed PRD version no longer matches the current draft. Refresh and review it again before approval.",
        "CONFLICT",
      );
    }
    if (mapped === "answer-clarification") {
      payload = ClarificationPayloadSchema.parse(payload);
      const questionAliases: Record<string, string> = {
        "CLR-001": "cq-retention",
        "CLR-002": "cq-channel",
        "CLR-003": "cq-performance",
      };
      payload = {
        ...payload,
        questionId:
          questionAliases[String(payload.questionId ?? "")] ??
          payload.questionId,
        response: payload.response ?? payload.answer,
        disposition: payload.disposition ?? "Answered",
      };
    }
    if (mapped === "run-review")
      current = prepareForQualityReview(current, options.correlationId);
    if (mapped === "export")
      await generateCanonicalExports(current, new Date().toISOString());
    const actionInput: DemoActionInput = {
      questionId:
        typeof payload.questionId === "string" ? payload.questionId : undefined,
      response:
        typeof payload.response === "string" ? payload.response : undefined,
      disposition:
        payload.disposition === "Deferred" ||
        payload.disposition === "Not applicable" ||
        payload.disposition === "Continue with assumption"
          ? payload.disposition
          : ("Answered" as const),
      actorId:
        typeof payload.actorId === "string"
          ? payload.actorId
          : "demo-product-owner",
      actorDisplayName:
        typeof payload.actorDisplayName === "string"
          ? payload.actorDisplayName
          : "Demo Product Owner",
      actorRole:
        payload.actorRole !== undefined
          ? ActorRoleSchema.parse(payload.actorRole)
          : undefined,
      approvalRationale:
        typeof payload.approvalRationale === "string"
          ? payload.approvalRationale
          : "Human approval recorded with visible open questions retained for owner confirmation.",
      correlationId: options.correlationId,
      responseLanguage,
    };
    if (!demoMode && liveModelActions.has(mapped as LiveModelAction)) {
      try {
        next = await runLiveModelAction(
          current,
          mapped as LiveModelAction,
          options.modelProvider ?? OpenAIModelProvider.fromEnv(),
          {
            findingIds: Array.isArray(payload.findingIds)
              ? payload.findingIds.filter(
                  (findingId): findingId is string =>
                    typeof findingId === "string",
                )
              : undefined,
            correlationId: options.correlationId,
            responseLanguage,
          },
        );
      } catch (error) {
        if (error instanceof LiveModelCallError) {
          recordModelFailure(current, error, options.correlationId);
          current = recordActionDecision(
            before,
            current,
            mapped,
            payload,
            requestId,
            actor,
            fingerprint,
          );
          current.auditEvents.at(-1)!.metadata.requestOutcome = "failed";
          await persistProjectSnapshot(
            CanonicalProjectSchema.parse(current),
            identifier === "demo" ? "demo" : undefined,
            { before },
          );
        }
        throw error;
      }
    } else {
      next = runActionSafely(current, mapped as DemoAction, actionInput);
    }
  }
  next.metadata.demoMode = demoMode;
  if (payload.demoFixture === true) {
    for (const event of next.auditEvents.slice(initialAuditCount)) {
      event.metadata = { ...event.metadata, demoFixture: true };
    }
  }
  next = recordActionDecision(
    before,
    next,
    mapped,
    { ...payload, proposalEventId: originalPayload.proposalEventId },
    requestId,
    actor,
    fingerprint,
  );
  return persistProjectSnapshot(
    next,
    identifier === "demo" ? "demo" : undefined,
    { before },
  );
}

export async function executeProjectAction(
  identifier: string,
  action: string,
  payload: Record<string, unknown> = {},
  options: ProjectActionOptions = {},
): Promise<CanonicalProject> {
  return withProjectMutationLock(identifier, () =>
    executeProjectActionUnlocked(identifier, action, payload, options),
  );
}

export async function withProjectMutationLock<T>(
  identifier: string,
  operation: (canonicalProjectId: string) => Promise<T>,
): Promise<T> {
  const canonicalProjectId = (await getProject(identifier)).metadata.projectId;
  if (activeProjectMutations.has(canonicalProjectId)) {
    throw requestError(
      "Another operation is already running for this project. Wait for it to finish before retrying.",
      "CONFLICT",
    );
  }
  activeProjectMutations.add(canonicalProjectId);
  try {
    return await operation(canonicalProjectId);
  } finally {
    activeProjectMutations.delete(canonicalProjectId);
  }
}
