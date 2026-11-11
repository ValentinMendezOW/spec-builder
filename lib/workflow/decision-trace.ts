import { createHash } from "node:crypto";
import {
  AuditEventSchema,
  CanonicalProjectSchema,
  type AuditEvent,
  type CanonicalProject,
  type DecisionKind,
  type DecisionStage,
  type DecisionTrace,
} from "@/lib/schemas";

export type DecisionActor = Pick<
  AuditEvent,
  "actorType" | "actorDisplayName" | "actorRole" | "identityKind"
> & { actorId: string | null };

export type ProjectDecisionInput = {
  kind: DecisionKind;
  summary: string;
  rationale: string;
  correlationId: string;
  requestKey?: string;
  actor: DecisionActor;
  stage?: DecisionStage;
  items?: DecisionTrace["items"];
  evidence?: Array<{
    documentId: string;
    chunkId?: string | null;
    sourceChecksum?: string | null;
  }>;
  supersedesEventId?: string | null;
  proposalEventId?: string | null;
  proposedContent?: DecisionTrace["proposedContent"];
};

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** Audit records link these snapshots; omitting the links avoids recursive hashes. */
export function decisionSnapshot(project: CanonicalProject): CanonicalProject {
  return CanonicalProjectSchema.parse({ ...project, auditEvents: [] });
}

export function decisionSnapshotReference(
  project: CanonicalProject,
): DecisionTrace["afterSnapshot"] {
  const sha256 = digest(decisionSnapshot(project));
  return { snapshotId: `project-snapshot-${sha256}`, sha256 };
}

/** Deterministic request identity, independent of generated content and timestamp. */
export function projectDecisionEventId(
  projectId: string,
  correlationId: string,
  kind: DecisionKind,
): string {
  return `decision-${digest([projectId, correlationId, kind])}`;
}

function decisionStage(project: CanonicalProject): DecisionStage {
  switch (project.workflowRuns.at(-1)?.state) {
    case "EXPORTED":
    case "APPROVED":
      return "export";
    case "HUMAN_REVIEW":
      return "approval";
    case "GENERATED":
    case "DETERMINISTIC_VALIDATION":
    case "MODEL_REVIEW":
    case "REVISION_REQUIRED":
    case "REVISING":
    case "FINAL_VALIDATION":
      return "quality";
    case "GENERATING":
    case "READY_TO_GENERATE":
      return "drafting";
    default:
      return project.prd ? "quality" : "discovery";
  }
}

function supersessionFamily(kind: DecisionKind): string {
  return [
    "clarification-answer",
    "clarification-defer",
    "proposal-acceptance",
  ].includes(kind)
    ? "clarification-response"
    : kind;
}

function canSupersedeAutomatically(kind: DecisionKind): boolean {
  return ![
    "workflow-operation",
    "source-change",
    "new-version",
    "project-created",
    "reset",
    "feedback",
  ].includes(kind);
}

/**
 * Server-owned attribution on the existing audit stream. This does not approve,
 * change a workflow policy, or infer a person's identity from a selected role.
 */
export function recordProjectDecision(
  before: CanonicalProject,
  updated: CanonicalProject,
  input: ProjectDecisionInput,
): CanonicalProject {
  if (before.metadata.projectId !== updated.metadata.projectId)
    throw new Error("Decision snapshots must belong to the same project.");
  if (input.kind === "approval" && input.actor.actorType !== "Human")
    throw new Error("Only a human can record an approval decision.");
  const next = structuredClone(updated);
  const eventId = projectDecisionEventId(
    next.metadata.projectId,
    input.requestKey ?? input.correlationId,
    input.kind,
  );
  if (before.auditEvents.some((event) => event.eventId === eventId))
    return structuredClone(before);
  const existing = next.auditEvents.find((event) => event.eventId === eventId);
  if (existing) return next;

  const priorIds = new Set(before.auditEvents.map((event) => event.eventId));
  const actor = {
    ...input.actor,
    actorId: input.actor.actorId ?? "unrecorded",
    actorDisplayName: input.actor.actorDisplayName ?? null,
    actorRole: input.actor.actorRole ?? null,
    identityKind: input.actor.identityKind ?? "unknown",
  };
  const priorUsage = new Set(before.modelUsage.map((usage) => usage.usageId));
  const newUsage = next.modelUsage.filter(
    (usage) => !priorUsage.has(usage.usageId),
  );
  function attributeNewEvent(
    event: Pick<
      AuditEvent,
      | "actorType"
      | "actorId"
      | "actorDisplayName"
      | "actorRole"
      | "identityKind"
      | "modelCallId"
    >,
  ) {
    if (event.actorType === "Human" && actor.actorType === "Human") {
      Object.assign(event, actor);
    } else if (event.actorType === "System") {
      event.actorDisplayName ??= "Spec Builder workflow";
      event.actorRole = null;
      event.identityKind = "system";
    } else if (event.actorType === "Model") {
      const usage =
        next.modelUsage.find(
          (entry) =>
            entry.callId === event.modelCallId ||
            entry.usageId === event.modelCallId,
        ) ?? (newUsage.length === 1 ? newUsage[0] : null);
      event.actorDisplayName ??= usage?.model ?? null;
      event.actorRole = null;
      event.identityKind = "model";
    }
  }
  for (const event of next.auditEvents) {
    if (!priorIds.has(event.eventId)) attributeNewEvent(event);
  }
  const priorTransitionIds = new Set(
    before.workflowRuns.flatMap((run) =>
      run.transitions.map((transition) => transition.transitionId),
    ),
  );
  for (const run of next.workflowRuns)
    for (const transition of run.transitions)
      if (!priorTransitionIds.has(transition.transitionId))
        attributeNewEvent(transition);

  // New journal dates are the server's clock, never imported/client/demo dates.
  const timestamp = new Date().toISOString();
  next.metadata.updatedAt = timestamp;
  const items = input.items ?? [];
  const evidence = (input.evidence ?? []).map((reference) => {
    const source =
      next.sources.find((entry) => entry.documentId === reference.documentId) ??
      before.sources.find((entry) => entry.documentId === reference.documentId);
    if (
      !source ||
      (reference.chunkId &&
        !source.chunks.some((chunk) => chunk.chunkId === reference.chunkId))
    )
      throw new Error(
        "A decision evidence reference must identify a recorded source and fragment.",
      );
    if (
      reference.sourceChecksum &&
      reference.sourceChecksum !== source.checksum
    )
      throw new Error(
        "A decision evidence reference must match the recorded source checksum.",
      );
    return {
      documentId: source.documentId,
      chunkId: reference.chunkId ?? null,
      sourceChecksum: source.checksum,
    };
  });
  const runId = next.workflowRuns.at(-1)!.runId;
  const previous = before.auditEvents.findLast(
    (event) =>
      event.runId === runId &&
      event.decision &&
      canSupersedeAutomatically(input.kind) &&
      supersessionFamily(event.decision.kind) ===
        supersessionFamily(input.kind) &&
      items.length > 0 &&
      event.decision.items.length === items.length &&
      event.decision.items.every((item) =>
        items.some(
          (candidate) =>
            candidate.kind === item.kind && candidate.id === item.id,
        ),
      ),
  );
  const supersedesEventId =
    input.supersedesEventId ?? previous?.eventId ?? null;
  for (const linkedId of [supersedesEventId, input.proposalEventId])
    if (
      linkedId &&
      !before.auditEvents.some((event) => event.eventId === linkedId)
    )
      throw new Error(
        "A linked decision must already exist in this project's audit history.",
      );

  next.auditEvents.push(
    AuditEventSchema.parse({
      eventId,
      projectId: next.metadata.projectId,
      runId,
      // This is a decision journal entry, not evidence that a workflow step ran.
      // Existing transition records remain the only source for review/export state.
      previousState: null,
      newState: null,
      timestamp,
      ...actor,
      reason: input.summary,
      relatedArtifactVersion: next.prd?.version ?? before.prd?.version ?? null,
      modelCallId: null,
      correlationId: input.correlationId,
      metadata: { decisionKind: input.kind },
      decision: {
        kind: input.kind,
        summary: input.summary,
        rationale: input.rationale,
        stage: input.stage ?? decisionStage(before),
        documentVersion: next.prd?.version ?? before.prd?.version ?? null,
        items,
        evidence,
        beforeSnapshot: decisionSnapshotReference(before),
        afterSnapshot: decisionSnapshotReference(next),
        supersedesEventId,
        proposalEventId: input.proposalEventId ?? null,
        ...(input.proposedContent
          ? { proposedContent: input.proposedContent }
          : {}),
      },
    }),
  );
  return CanonicalProjectSchema.parse(next);
}
