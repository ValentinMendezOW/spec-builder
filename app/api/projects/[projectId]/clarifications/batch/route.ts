import { requestActor, payloadActor } from "@/lib/api/request-actor";
import { recordProjectDecision } from "@/lib/workflow/decision-trace";
import {
  isRecordedMutation,
  mutationFingerprint,
} from "@/lib/workflow/action-decisions";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import {
  publicProject,
  withProjectMutationLock,
} from "@/lib/api/project-service";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import { ClarificationBatchApplySchema } from "@/lib/schemas/clarification-batch";
import { applyClarificationBatch } from "@/lib/workflow/clarification-batch";
import { assertDemoFixtureEnabled } from "@/lib/workflow/demo-fixture-policy";

type Context = { params: Promise<{ projectId: string }> };
export async function POST(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { projectId } = await context.params;
    const input = ClarificationBatchApplySchema.parse(await request.json());
    assertDemoFixtureEnabled(input.demoFixture);
    const result = await withProjectMutationLock(
      projectId,
      async (canonicalId) => {
        const before = await getProject(canonicalId);
        const actor = requestActor(request) ?? payloadActor(input);
        const fingerprint = mutationFingerprint(
          "clarification-batch",
          input,
          actor,
        );
        if (isRecordedMutation(before, id, fingerprint))
          return publicProject(before);
        const proposal = input.proposalEventId
          ? before.auditEvents.find(
              (event) =>
                event.eventId === input.proposalEventId &&
                event.decision?.kind === "proposal" &&
                event.runId === before.workflowRuns.at(-1)?.runId,
            )
          : null;
        if (
          input.proposalEventId &&
          (!proposal ||
            input.answers.some(
              (answer) =>
                !proposal.decision?.items.some(
                  (item) =>
                    item.kind === "question" && item.id === answer.questionId,
                ),
            ))
        )
          throw Object.assign(
            new Error(
              "The accepted proposal must belong to the reviewed questions.",
            ),
            { code: "CONFLICT" },
          );
        let project = applyClarificationBatch(
          before,
          {
            ...input,
            actorId: actor.actorId ?? "unrecorded",
            actorDisplayName: actor.actorDisplayName ?? "Not recorded",
          },
          id,
        );
        project = recordProjectDecision(before, project, {
          kind: proposal ? "proposal-acceptance" : "clarification-answer",
          summary:
            "Explicitly confirmed a batch of reviewed clarification responses.",
          rationale:
            "The individual responses and disposition reasons are retained in the linked canonical snapshot.",
          correlationId: id,
          actor,
          proposalEventId: proposal?.eventId,
          items: input.answers.map((answer) => ({
            kind: "question" as const,
            id: answer.questionId,
          })),
          evidence: before.clarificationQuestions
            .filter((question) =>
              input.answers.some(
                (answer) => answer.questionId === question.questionId,
              ),
            )
            .flatMap((question) =>
              question.sourceReferences.map(({ documentId, chunkId }) => ({
                documentId,
                chunkId,
              })),
            ),
        });
        project.auditEvents.at(-1)!.metadata.requestFingerprint = fingerprint;
        if (input.demoFixture)
          project.auditEvents.at(-1)!.metadata.demoFixture = true;
        await persistProjectSnapshot(project, undefined, { before });
        return publicProject(project);
      },
    );
    return ok(result, id);
  } catch (error) {
    return routeError(error, id);
  }
}
