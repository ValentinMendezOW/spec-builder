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
        const project = applyClarificationBatch(
          await getProject(canonicalId),
          input,
          id,
        );
        await persistProjectSnapshot(project);
        return publicProject(project);
      },
    );
    return ok(result, id);
  } catch (error) {
    return routeError(error, id);
  }
}
