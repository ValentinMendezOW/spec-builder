import { randomUUID } from "node:crypto";
import {
  FeedbackPayloadSchema,
  StakeholderPayloadSchema,
} from "@/lib/api/intake-payloads";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { stakeholderQuestion } from "@/lib/workflow/intake-discovery";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { transitionWorkflow } from "@/lib/workflow/state-machine";
import { updateIntakeBlockerState } from "@/lib/workflow/intake-blockers";

function conflict(message: string): never {
  throw Object.assign(new Error(message), { code: "CONFLICT" });
}
function mutationTimestamp(project: CanonicalProject): string {
  return new Date(
    Math.max(
      Date.now(),
      Date.parse(project.metadata.updatedAt) + 1,
      Date.parse(
        project.auditEvents.at(-1)?.timestamp ?? project.metadata.updatedAt,
      ) + 1,
    ),
  ).toISOString();
}
function audit(
  project: CanonicalProject,
  reason: string,
  timestamp: string,
  correlationId: string,
  metadata: Record<string, string>,
): void {
  project.auditEvents.push({
    eventId: `audit-${randomUUID()}`,
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)!.runId,
    previousState: null,
    newState: null,
    timestamp,
    actorType: "Human",
    actorId: "local-user",
    reason,
    relatedArtifactVersion: project.prd?.version ?? null,
    modelCallId: null,
    correlationId,
    metadata,
  });
  project.metadata.updatedAt = timestamp;
}

export function saveStakeholderInput(
  raw: CanonicalProject,
  payload: Record<string, unknown>,
  correlationId = `corr-${randomUUID()}`,
): CanonicalProject {
  const input = StakeholderPayloadSchema.parse(payload);
  let project = CanonicalProjectSchema.parse(structuredClone(raw));
  const run = project.workflowRuns.at(-1)!;
  if (
    project.prd ||
    ![
      "DRAFT_INTAKE",
      "SOURCES_INGESTED",
      "CLARIFICATION_REQUIRED",
      "READY_TO_GENERATE",
      "BLOCKED",
    ].includes(run.state)
  )
    conflict("Update stakeholder input before generating the first draft.");
  project.intakeConsistency = null;
  const timestamp = mutationTimestamp(project);
  const stakeholderId = input.stakeholderId ?? `stakeholder-${randomUUID()}`;
  const existing = project.stakeholderInputs.find(
    (entry) => entry.stakeholderId === stakeholderId,
  );
  if (input.stakeholderId && !existing)
    conflict(
      "The selected stakeholder no longer exists. Refresh the checklist.",
    );
  const stakeholder = { ...input, stakeholderId, updatedAt: timestamp };
  if (existing) Object.assign(existing, stakeholder);
  else project.stakeholderInputs.push(stakeholder);
  if (project.readiness) {
    const question = stakeholderQuestion(
      project.metadata.projectId,
      { ...stakeholder, inputStatus: "Pending" },
      project.metadata.outputLanguage,
    );
    const oldQuestion = project.clarificationQuestions.find(
      (entry) => entry.questionId === question.questionId,
    );
    if (oldQuestion) Object.assign(oldQuestion, question);
    else project.clarificationQuestions.push(question);
    if (run.state === "READY_TO_GENERATE") {
      const transition = transitionWorkflow(run, {
        newState: "CLARIFICATION_REQUIRED",
        timestamp,
        actorType: "Human",
        actorId: "local-user",
        reason:
          "Stakeholder input changed; review the updated contributor question before drafting.",
        correlationId,
      });
      project.workflowRuns[project.workflowRuns.length - 1] = transition.run;
      project.auditEvents.push(transition.auditEvent);
    }
    if (input.inputStatus !== "Pending")
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        response: input.response,
        disposition:
          input.inputStatus === "Contributed" ? "Answered" : "Not applicable",
        actorDisplayName: input.name,
        correlationId,
      });
    project.readiness!.clarificationQuestions = structuredClone(
      project.clarificationQuestions,
    );
  }
  audit(
    project,
    "Updated a stakeholder contribution checklist entry.",
    mutationTimestamp(project),
    correlationId,
    { stakeholderId, inputStatus: input.inputStatus },
  );
  updateIntakeBlockerState(project, "local-user", correlationId);
  return CanonicalProjectSchema.parse(project);
}

export function recordDraftFeedback(
  raw: CanonicalProject,
  payload: Record<string, unknown>,
  correlationId = `corr-${randomUUID()}`,
): CanonicalProject {
  const input = FeedbackPayloadSchema.parse(payload);
  const project = CanonicalProjectSchema.parse(structuredClone(raw));
  const version = project.prdVersions.find(
    (candidate) => candidate.versionId === input.versionId,
  );
  if (!version)
    conflict("Choose an existing draft version before giving feedback.");
  if (
    input.sectionId &&
    !version.snapshot.sections.some(
      (section) => section.sectionId === input.sectionId,
    )
  )
    conflict("The selected section does not belong to that version.");
  const timestamp = mutationTimestamp(project);
  project.draftFeedback.push({
    ...input,
    feedbackId: `feedback-${randomUUID()}`,
    sectionId: input.sectionId ?? null,
    createdAt: timestamp,
  });
  audit(
    project,
    "Recorded draft feedback for a version; approval status is unchanged.",
    timestamp,
    correlationId,
    { versionId: input.versionId, rating: input.rating },
  );
  return CanonicalProjectSchema.parse(project);
}
