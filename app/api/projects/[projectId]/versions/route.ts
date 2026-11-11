import { correlationId, ok, routeError } from "@/lib/api/http";
import { getProject, getDecisionSnapshot } from "@/lib/db/projects";
import type { ProjectRouteContext } from "@/lib/api/action-route";
export async function GET(request: Request, context: ProjectRouteContext) {
  const id = correlationId(request);
  try {
    const { projectId } = await context.params;
    const requestedSnapshot = new URL(request.url).searchParams.get(
      "decisionSnapshot",
    );
    if (requestedSnapshot) {
      if (!/^project-snapshot-[a-f0-9]{64}$/.test(requestedSnapshot))
        throw Object.assign(new Error("Invalid decision snapshot reference."), {
          code: "NOT_FOUND",
        });
      const project = await getProject(projectId);
      const snapshot = await getDecisionSnapshot(
        project.metadata.projectId,
        requestedSnapshot,
      );
      return ok(
        {
          snapshotId: requestedSnapshot,
          sha256: requestedSnapshot.slice("project-snapshot-".length),
          project: snapshot,
        },
        id,
      );
    }
    return ok((await getProject(projectId)).prdVersions, id);
  } catch (error) {
    return routeError(error, id);
  }
}
