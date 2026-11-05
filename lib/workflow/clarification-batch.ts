import { createHash, randomUUID } from "node:crypto";
import {
  CanonicalProjectSchema,
  type CanonicalProject,
} from "@/lib/schemas/canonical";
import { ClarificationBatchApplySchema } from "@/lib/schemas/clarification-batch";
import {
  intakeBlockerFingerprint,
  refreshIntakeBlockers,
} from "@/lib/workflow/intake-blockers";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { assertDemoFixtureEnabled } from "@/lib/workflow/demo-fixture-policy";
import { curatedDemoClarification } from "@/fixtures/demo-clarification-answers";

function conflict(message: string): never {
  throw Object.assign(new Error(message), { code: "CONFLICT" });
}

/** Suggestions remain applicable only to their exact question, source and decision state. */
export function clarificationBatchFingerprint(
  project: CanonicalProject,
): string {
  project = CanonicalProjectSchema.parse(structuredClone(project));
  refreshIntakeBlockers(project);
  return createHash("sha256")
    .update(
      JSON.stringify({
        intake: intakeBlockerFingerprint(project),
        questions: project.clarificationQuestions,
        answers: project.clarificationAnswers,
        blockers: project.intakeBlockers,
        draft: project.prd?.version ?? null,
        state: project.workflowRuns.at(-1)?.state,
      }),
    )
    .digest("hex");
}

export function assertClarificationIntakeEditable(
  project: CanonicalProject,
): void {
  if (
    project.prd ||
    !["BLOCKED", "CLARIFICATION_REQUIRED", "READY_TO_GENERATE"].includes(
      project.workflowRuns.at(-1)?.state ?? "",
    )
  )
    conflict(
      "Review intake answers before drafting, after the active analysis has finished.",
    );
}

/** All-or-nothing human recording; models cannot call this as an approval operation. */
export function applyClarificationBatch(
  raw: CanonicalProject,
  payload: unknown,
  correlationId = `corr-${randomUUID()}`,
): CanonicalProject {
  const input = ClarificationBatchApplySchema.parse(payload);
  assertDemoFixtureEnabled(input.demoFixture);
  let project = CanonicalProjectSchema.parse(structuredClone(raw));
  const originalAuditCount = project.auditEvents.length;
  refreshIntakeBlockers(project);
  assertClarificationIntakeEditable(project);
  if (input.inputFingerprint !== clarificationBatchFingerprint(project))
    conflict(
      "The intake changed. Request fresh suggestions and review them before recording decisions.",
    );
  for (const answer of input.answers) {
    const question = project.clarificationQuestions.find(
      (entry) => entry.questionId === answer.questionId,
    );
    if (!question || !["Open", "Deferred"].includes(question.status))
      conflict(
        "A selected question is no longer open or deferred. Refresh the intake.",
      );
    if (
      input.demoFixture &&
      !curatedDemoClarification(
        project,
        question,
        project.metadata.outputLanguage,
      )
    )
      conflict(
        "The current questions or sources do not match the curated demo example. Review them individually or reset the demonstration.",
      );
    if (
      question.purpose === "Contradiction" ||
      project.intakeBlockers.some(
        (blocker) => blocker.questionId === answer.questionId,
      )
    )
      conflict(
        "Record critical blocker decisions using their specific resolution and evidence controls.",
      );
  }
  for (const answer of input.answers)
    project = runDemoAction(project, "answer-clarification", {
      questionId: answer.questionId,
      response: answer.response,
      disposition: answer.disposition,
      actorId: input.actorId,
      actorDisplayName: input.actorDisplayName,
      correlationId,
    });
  const timestamp = new Date(
    Math.max(Date.now(), Date.parse(project.metadata.updatedAt) + 1),
  ).toISOString();
  project.auditEvents.push({
    eventId: `audit-${randomUUID()}`,
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)!.runId,
    previousState: null,
    newState: null,
    timestamp,
    actorType: "Human",
    actorId: input.actorId ?? "local-product-owner",
    reason:
      "Recorded an explicitly reviewed batch of human intake responses; document approval is unchanged.",
    relatedArtifactVersion: null,
    modelCallId: null,
    correlationId,
    metadata: {
      questionIds: input.answers.map((answer) => answer.questionId).join(","),
      answerCount: input.answers.length,
      actorDisplayName: input.actorDisplayName ?? "Product Owner",
      ...(input.demoFixture ? { demoFixture: true } : {}),
    },
  });
  project.metadata.updatedAt = timestamp;
  project.intakeConsistency = null;
  if (input.demoFixture)
    for (const event of project.auditEvents.slice(originalAuditCount))
      event.metadata = { ...event.metadata, demoFixture: true };
  return CanonicalProjectSchema.parse(project);
}
