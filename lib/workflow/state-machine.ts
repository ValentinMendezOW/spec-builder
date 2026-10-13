import type {
  AuditEvent,
  WorkflowRun,
  WorkflowState,
  WorkflowTransition,
} from "@/lib/schemas";

const transitions: Record<WorkflowState, readonly WorkflowState[]> = {
  DRAFT_INTAKE: ["SOURCES_INGESTED", "FAILED"],
  SOURCES_INGESTED: ["READINESS_ANALYZED", "FAILED"],
  READINESS_ANALYZED: [
    "CLARIFICATION_REQUIRED",
    "READY_TO_GENERATE",
    "BLOCKED",
    "FAILED",
  ],
  CLARIFICATION_REQUIRED: ["READY_TO_GENERATE", "BLOCKED", "FAILED"],
  READY_TO_GENERATE: [
    "CLARIFICATION_REQUIRED",
    "BLOCKED",
    "GENERATING",
    "FAILED",
  ],
  GENERATING: ["GENERATED", "FAILED"],
  GENERATED: ["DETERMINISTIC_VALIDATION", "FAILED"],
  DETERMINISTIC_VALIDATION: [
    "GENERATED",
    "MODEL_REVIEW",
    "REVISION_REQUIRED",
    "HUMAN_REVIEW",
    "BLOCKED",
    "FAILED",
  ],
  MODEL_REVIEW: [
    "REVISION_REQUIRED",
    "FINAL_VALIDATION",
    "HUMAN_REVIEW",
    "BLOCKED",
    "FAILED",
  ],
  REVISION_REQUIRED: [
    "GENERATED",
    "REVISING",
    "HUMAN_REVIEW",
    "BLOCKED",
    "FAILED",
  ],
  REVISING: ["FINAL_VALIDATION", "FAILED"],
  FINAL_VALIDATION: [
    "GENERATED",
    "HUMAN_REVIEW",
    "REVISION_REQUIRED",
    "BLOCKED",
    "FAILED",
  ],
  HUMAN_REVIEW: [
    "GENERATED",
    "APPROVED",
    "REVISION_REQUIRED",
    "BLOCKED",
    "FAILED",
  ],
  APPROVED: ["EXPORTED", "JIRA_DRY_RUN", "FAILED"],
  EXPORTED: ["JIRA_DRY_RUN", "FAILED"],
  JIRA_DRY_RUN: ["JIRA_PUBLISHED", "EXPORTED", "BLOCKED", "FAILED"],
  JIRA_PUBLISHED: ["EXPORTED"],
  BLOCKED: [
    "GENERATED",
    "CLARIFICATION_REQUIRED",
    "READY_TO_GENERATE",
    "HUMAN_REVIEW",
    "REVISION_REQUIRED",
    "FAILED",
  ],
  FAILED: ["DRAFT_INTAKE", "SOURCES_INGESTED"],
};

export const ALLOWED_WORKFLOW_TRANSITIONS = transitions;

export function isTransitionAllowed(
  from: WorkflowState,
  to: WorkflowState,
): boolean {
  return transitions[from].includes(to);
}

export class InvalidWorkflowTransitionError extends Error {
  constructor(
    public readonly from: WorkflowState,
    public readonly to: WorkflowState,
  ) {
    super(`Invalid workflow transition: ${from} -> ${to}`);
    this.name = "InvalidWorkflowTransitionError";
  }
}

type TransitionInput = {
  newState: WorkflowState;
  timestamp: string;
  actorType: WorkflowTransition["actorType"];
  actorId: string;
  reason: string;
  relatedArtifactVersion?: string | null;
  modelCallId?: string | null;
  correlationId: string;
};

export function transitionWorkflow(
  run: WorkflowRun,
  input: TransitionInput,
): {
  run: WorkflowRun;
  transition: WorkflowTransition;
  auditEvent: AuditEvent;
} {
  if (!isTransitionAllowed(run.state, input.newState)) {
    throw new InvalidWorkflowTransitionError(run.state, input.newState);
  }

  const sequence = run.transitions.length + 1;
  const transition: WorkflowTransition = {
    transitionId: `${run.runId}-transition-${String(sequence).padStart(3, "0")}`,
    previousState: run.state,
    newState: input.newState,
    timestamp: input.timestamp,
    actorType: input.actorType,
    actorId: input.actorId,
    reason: input.reason,
    relatedArtifactVersion: input.relatedArtifactVersion ?? null,
    modelCallId: input.modelCallId ?? null,
  };
  const nextRun: WorkflowRun = {
    ...run,
    state: input.newState,
    completedAt: ["JIRA_PUBLISHED", "BLOCKED", "FAILED"].includes(
      input.newState,
    )
      ? input.timestamp
      : null,
    blockedReason: input.newState === "BLOCKED" ? input.reason : null,
    transitions: [...run.transitions, transition],
  };
  const auditEvent: AuditEvent = {
    eventId: `${run.runId}-audit-${String(sequence).padStart(3, "0")}`,
    projectId: run.projectId,
    runId: run.runId,
    previousState: transition.previousState,
    newState: transition.newState,
    timestamp: transition.timestamp,
    actorType: transition.actorType,
    actorId: transition.actorId,
    reason: transition.reason,
    relatedArtifactVersion: transition.relatedArtifactVersion,
    modelCallId: transition.modelCallId,
    correlationId: input.correlationId,
    metadata: {},
  };

  return { run: nextRun, transition, auditEvent };
}
