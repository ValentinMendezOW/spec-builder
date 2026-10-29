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
        const project = await getProject(canonicalId);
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
          if (usage) {
            project.modelUsage.push(usage);
            await persistProjectSnapshot(project);
          }
          return result;
        } catch (error) {
          if (error instanceof LiveModelCallError) {
            recordModelFailure(project, error, id);
            await persistProjectSnapshot(project);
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
