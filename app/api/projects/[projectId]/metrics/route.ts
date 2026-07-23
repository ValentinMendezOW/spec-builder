import { correlationId, ok, routeError } from "@/lib/api/http";
import { getProject } from "@/lib/db/projects";
import type { ProjectRouteContext } from "@/lib/api/action-route";
export async function GET(request: Request, context: ProjectRouteContext) {
  const id = correlationId(request);
  try {
    const { projectId } = await context.params;
    const project = await getProject(projectId);
    const totalTokens = project.modelUsage.reduce(
      (sum, item) => sum + item.totalTokens,
      0,
    );
    const averageLatencyMs = project.modelUsage.length
      ? Math.round(
          project.modelUsage.reduce((sum, item) => sum + item.latencyMs, 0) /
            project.modelUsage.length,
        )
      : 0;
    return ok(
      {
        usage: project.modelUsage,
        totalTokens,
        averageLatencyMs,
        revisionLoops: project.workflowRuns.reduce(
          (sum, run) => sum + run.revisionCount,
          0,
        ),
        mockMode: project.metadata.demoMode,
      },
      id,
    );
  } catch (error) {
    return routeError(error, id);
  }
}
