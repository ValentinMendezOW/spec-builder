import { recordProjectDecision } from "@/lib/workflow/decision-trace";
import {
  isRecordedMutation,
  mutationFingerprint,
} from "@/lib/workflow/action-decisions";
import { z } from "zod";
import { LiveModelCallError, OpenAIModelProvider } from "@/lib/ai";
import { suggestClarificationAnswer } from "@/lib/ai/clarification-suggestion";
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
import { refreshIntakeBlockers } from "@/lib/workflow/intake-blockers";
import { OutputLanguageSchema } from "@/lib/schemas";

const RequestSchema = z
  .object({
    questionId: z.string().trim().min(1).max(160),
    outputLanguage: z.enum(["English", "Spanish"]).optional(),
    responseLanguage: OutputLanguageSchema.optional(),
  })
  .strict()
  .refine(
    (input) =>
      !input.outputLanguage ||
      !input.responseLanguage ||
      input.outputLanguage === input.responseLanguage,
    {
      path: ["responseLanguage"],
      message: "Choose one consistent response language.",
    },
  );
type Context = { params: Promise<{ projectId: string }> };
export async function POST(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { projectId } = await context.params;
    const { questionId, outputLanguage, responseLanguage } =
      RequestSchema.parse(await request.json());
    const suggestion = await withProjectMutationLock(
      projectId,
      async (canonicalId) => {
        let project = await getProject(canonicalId);
        const before = structuredClone(project);
        const fingerprint = mutationFingerprint("clarification-proposal", {
          questionId,
          outputLanguage,
          responseLanguage,
        });
        if (isRecordedMutation(before, id, fingerprint))
          throw Object.assign(
            new Error(
              "This proposal request has already completed. Consult its recorded decision before requesting another proposal.",
            ),
            { code: "CONFLICT" },
          );
        refreshIntakeBlockers(project, responseLanguage ?? outputLanguage);
        const question = project.clarificationQuestions.find(
          (candidate) => candidate.questionId === questionId,
        );
        if (!question)
          throw Object.assign(
            new Error("The clarification question was not found."),
            { code: "NOT_FOUND" },
          );
        if (!["Open", "Deferred"].includes(question.status))
          throw Object.assign(
            new Error("That question already has a human answer."),
            { code: "CONFLICT" },
          );
        try {
          const { usage, ...result } = await suggestClarificationAnswer(
            project,
            question,
            project.metadata.demoMode
              ? undefined
              : OpenAIModelProvider.fromEnv(),
            responseLanguage ?? outputLanguage,
          );
          if (usage) project.modelUsage.push(usage);
          project = recordProjectDecision(before, project, {
            kind: "proposal",
            summary:
              "Prepared an AI proposal for a clarification; no human decision recorded.",
            rationale:
              "The proposal requires explicit human review and acceptance.",
            correlationId: id,
            actor: {
              actorType: "Model",
              actorId: result.model,
              actorDisplayName: result.model,
              actorRole: null,
              identityKind: "model",
            },
            items: [{ kind: "question", id: questionId }],
            proposedContent: [
              { questionId, text: result.suggestion, basis: result.basis },
            ],
            evidence: result.sourceReferences.map(
              ({ documentId, chunkId }) => ({ documentId, chunkId }),
            ),
          });
          project.auditEvents.at(-1)!.metadata.requestFingerprint = fingerprint;
          await persistProjectSnapshot(project, undefined, { before });
          return {
            ...result,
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
    return ok(suggestion, id);
  } catch (error) {
    return routeError(error, id);
  }
}
