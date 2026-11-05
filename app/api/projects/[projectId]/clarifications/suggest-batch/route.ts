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
        const project = await getProject(canonicalId);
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
          if (usage || input.demoFixture) {
            await persistProjectSnapshot(project);
          }
          return suggestion;
        } catch (error) {
          if (error instanceof LiveModelCallError) {
            recordModelFailure(project, error, id);
            await persistProjectSnapshot(project);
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
