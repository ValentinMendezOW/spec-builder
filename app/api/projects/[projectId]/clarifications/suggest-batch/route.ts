import { recordProjectDecision } from "@/lib/workflow/decision-trace";
import {
  isRecordedMutation,
  mutationFingerprint,
} from "@/lib/workflow/action-decisions";
import { LiveModelCallError, OpenAIModelProvider } from "@/lib/ai";
import { suggestClarificationBatch } from "@/lib/ai/clarification-batch";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import {
  recordModelFailure,
  withProjectMutationLock,
} from "@/lib/api/project-service";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import { ClarificationBatchRequestSchema } from "@/lib/schemas/clarification-batch";
import {
  assertDemoFixtureEnabled,
  recordDemoFixturePreview,
} from "@/lib/workflow/demo-fixture-policy";

type Context = { params: Promise<{ projectId: string }> };
export async function POST(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { projectId } = await context.params;
    const input = ClarificationBatchRequestSchema.parse(await request.json());
    assertDemoFixtureEnabled(input.demoFixture);
    const result = await withProjectMutationLock(
      projectId,
      async (canonicalId) => {
        let project = await getProject(canonicalId);
        const before = structuredClone(project);
        const fingerprint = mutationFingerprint(
          "clarification-proposal",
          input,
        );
        if (isRecordedMutation(before, id, fingerprint))
          throw Object.assign(
            new Error(
              "This proposal request has already completed. Consult its recorded decision before requesting another proposal.",
            ),
            { code: "CONFLICT" },
          );
        try {
          const { usage, ...suggestion } = await suggestClarificationBatch(
            project,
            input,
            project.metadata.demoMode || input.demoFixture
              ? undefined
              : OpenAIModelProvider.fromEnv(),
          );
          if (usage) project.modelUsage.push(usage);
          if (input.demoFixture)
            recordDemoFixturePreview(project, input.questionIds, id);
          project = recordProjectDecision(before, project, {
            kind: "proposal",
            summary:
              "Prepared AI proposals for pending clarifications; no human decisions recorded.",
            rationale:
              "Each proposal requires explicit human review and acceptance.",
            correlationId: id,
            actor: {
              actorType: "Model",
              actorId: suggestion.model,
              actorDisplayName: suggestion.model,
              actorRole: null,
              identityKind: "model",
            },
            proposedContent: suggestion.suggestions.map((entry) => ({
              questionId: entry.questionId,
              text: entry.suggestion,
              basis: entry.basis,
            })),
            items: input.questionIds.map((questionId) => ({
              kind: "question" as const,
              id: questionId,
            })),
            evidence: suggestion.suggestions.flatMap((item) =>
              item.sourceReferences.map(({ documentId, chunkId }) => ({
                documentId,
                chunkId,
              })),
            ),
          });
          project.auditEvents.at(-1)!.metadata.requestFingerprint = fingerprint;
          if (input.demoFixture)
            project.auditEvents.at(-1)!.metadata.demoFixture = true;
          await persistProjectSnapshot(project, undefined, { before });
          return {
            ...suggestion,
            proposalEventId: project.auditEvents.at(-1)!.eventId,
          };
        } catch (error) {
          if (error instanceof LiveModelCallError) {
            recordModelFailure(project, error, id);
            project = recordProjectDecision(before, project, {
              kind: "workflow-operation",
              summary:
                "The model proposal request failed; no human decision was recorded.",
              rationale:
                "Retry requires a new request identifier; the failed request does not repeat the model call.",
              correlationId: id,
              actor: {
                actorType: "System",
                actorId: "proposal-provider-boundary",
                actorDisplayName: "Spec Builder workflow",
                actorRole: null,
                identityKind: "system",
              },
            });
            project.auditEvents.at(-1)!.metadata.requestFingerprint =
              fingerprint;
            project.auditEvents.at(-1)!.metadata.requestOutcome = "failed";
            await persistProjectSnapshot(project, undefined, { before });
          }
          throw error;
        }
      },
    );
    return ok(result, id);
  } catch (error) {
    return routeError(error, id);
  }
}
