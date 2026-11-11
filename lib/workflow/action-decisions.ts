import { createHash } from "node:crypto";
import type {
  CanonicalProject,
  DecisionKind,
  SourceReference,
} from "@/lib/schemas";
import { payloadActor, type DecisionActor } from "@/lib/api/request-actor";
import {
  recordProjectDecision,
  type ProjectDecisionInput,
} from "@/lib/workflow/decision-trace";

export function mutationFingerprint(
  action: string,
  payload: unknown,
  actor?: DecisionActor,
): string {
  function stable(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, item]) => [key, stable(item)]),
      );
    return value;
  }
  return createHash("sha256")
    .update(JSON.stringify(stable({ action, payload, actor })))
    .digest("hex");
}

/** A repeated request returns its saved result; reusing its key for other input is rejected. */
export function isRecordedMutation(
  project: CanonicalProject,
  correlationId: string,
  fingerprint: string,
  action?: string,
): boolean {
  const recorded = project.auditEvents.find(
    (event) =>
      event.correlationId === correlationId &&
      (!action || event.metadata.action === action) &&
      event.metadata.requestFingerprint,
  );
  if (!recorded) return false;
  if (recorded.metadata.requestFingerprint !== fingerprint)
    throw Object.assign(
      new Error(
        "This request identifier was already used for a different change.",
      ),
      { code: "CONFLICT" },
    );
  if (recorded.metadata.requestOutcome === "failed")
    throw Object.assign(
      new Error(
        "The previous model attempt failed. Start a new request to retry.",
      ),
      { code: "EXTERNAL_SERVICE_ERROR" },
    );
  return true;
}

export function recordActionDecision(
  before: CanonicalProject,
  next: CanonicalProject,
  action: string,
  payload: Record<string, unknown>,
  correlationId: string,
  actor = payloadActor(payload),
  fingerprint = mutationFingerprint(action, payload, actor),
): CanonicalProject {
  let kind: DecisionKind = "workflow-operation";
  let summary = "Requested a workflow operation.";
  const items: ProjectDecisionInput["items"] = [];
  let references: SourceReference[] = [];
  const rationale =
    [
      payload.rationale,
      payload.changeReason,
      payload.reason,
      payload.approvalRationale,
      payload.response,
      payload.answer,
      payload.comment,
    ].find(
      (value): value is string =>
        typeof value === "string" && Boolean(value.trim()),
    ) ?? "No additional rationale recorded.";
  if (action === "answer-clarification") {
    kind =
      payload.disposition === "Deferred"
        ? "clarification-defer"
        : "clarification-answer";
    summary =
      payload.disposition === "Deferred"
        ? "Deferred a clarification with a recorded explanation."
        : "Recorded a clarification response.";
    const question = next.clarificationQuestions.find(
      (entry) => entry.questionId === payload.questionId,
    );
    if (question) {
      items.push({ kind: "question", id: question.questionId });
      references = question.sourceReferences;
    }
  } else if (action === "resolve-intake-blocker") {
    kind = "conflict-resolution";
    summary = "Recorded a source-conflict resolution.";
    const blocker = next.intakeBlockers.find(
      (entry) => entry.blockerId === payload.blockerId,
    );
    if (blocker) items.push({ kind: "question", id: blocker.questionId });
    references = Array.isArray(payload.sourceReferences)
      ? (payload.sourceReferences as SourceReference[])
      : [];
  } else if (action === "override") {
    kind = before.prd ? "finding-decision" : "draft-authorization";
    summary = before.prd
      ? "Recorded a human decision on quality findings."
      : "Authorized drafting with unresolved decisions retained.";
    for (const id of Array.isArray(payload.findingIds)
      ? payload.findingIds
      : payload.findingId
        ? [payload.findingId]
        : [])
      if (typeof id === "string") items.push({ kind: "finding", id });
    if (!before.prd)
      for (const blocker of before.intakeBlockers.filter(
        (entry) => entry.status === "Open",
      ))
        items.push({ kind: "question", id: blocker.questionId });
  } else if (action === "manual-edit") {
    kind = "requirement-edit";
    summary = "Edited the canonical draft.";
    if (typeof payload.requirementId === "string") {
      items.push({ kind: "requirement", id: payload.requirementId });
      references =
        next.prd?.requirements.find(
          (entry) => entry.requirementId === payload.requirementId,
        )?.sourceReferences ?? [];
    }
    if (typeof payload.sectionId === "string")
      items.push({ kind: "section", id: payload.sectionId });
  } else if (action === "start-version") {
    kind = "new-version";
    summary = "Started a new review cycle while retaining prior decisions.";
    items.push({ kind: "project", id: next.metadata.projectId });
  } else if (action === "set-document-language") {
    kind = "document-language";
    summary = "Changed the language for the next document.";
    items.push({ kind: "project", id: next.metadata.projectId });
  } else if (action === "approve-prd") {
    kind = "approval";
    summary = "Explicitly approved the exact document version.";
    if (next.prd) items.push({ kind: "document", id: next.prd.documentId });
  } else if (action === "save-stakeholder") {
    kind = "stakeholder-input";
    summary = "Recorded a participant contribution or its status.";
    const id =
      typeof payload.stakeholderId === "string"
        ? payload.stakeholderId
        : next.stakeholderInputs.at(-1)?.stakeholderId;
    if (id) items.push({ kind: "stakeholder", id });
  } else if (action === "record-feedback") {
    kind = "feedback";
    summary = "Recorded feedback on a draft version.";
    if (typeof payload.versionId === "string")
      items.push({ kind: "version", id: payload.versionId });
  } else {
    summary =
      (
        {
          "analyze-readiness": "Requested source and readiness analysis.",
          "generate-prd": "Requested generation of the canonical draft.",
          "run-review": "Requested review of the current document.",
          "revise-prd": "Requested supported corrections to the draft.",
          export: "Exported the approved document.",
        } as Record<string, string>
      )[action] ?? summary;
    items.push({ kind: "project", id: next.metadata.projectId });
  }
  let proposalEventId: string | null = null;
  if (typeof payload.proposalEventId === "string") {
    const proposal = before.auditEvents.find(
      (entry) =>
        entry.eventId === payload.proposalEventId &&
        entry.decision?.kind === "proposal" &&
        entry.runId === before.workflowRuns.at(-1)?.runId,
    );
    if (
      !proposal ||
      !proposal.decision?.items.some((item) =>
        items.some(
          (target) => item.kind === target.kind && item.id === target.id,
        ),
      )
    )
      throw Object.assign(
        new Error("The accepted proposal must belong to the reviewed item."),
        { code: "CONFLICT" },
      );
    proposalEventId = proposal.eventId;
    kind = "proposal-acceptance";
    summary =
      "Explicitly accepted an AI-assisted proposal as a human response.";
  }
  const result = recordProjectDecision(before, next, {
    kind,
    summary,
    rationale: rationale.slice(0, 4000),
    correlationId,
    requestKey: `${correlationId}:${action}`,
    actor,
    items,
    proposalEventId,
    evidence: references.map(({ documentId, chunkId }) => ({
      documentId,
      chunkId,
    })),
  });
  // Rationale is in the controlled decision contract, never operational metadata.
  const event = result.auditEvents.at(-1)!;
  event.metadata.requestFingerprint = fingerprint;
  event.metadata.action = action;
  if (payload.demoFixture === true) event.metadata.demoFixture = true;
  return result;
}
