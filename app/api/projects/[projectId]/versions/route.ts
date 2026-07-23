import { correlationId, ok, routeError } from "@/lib/api/http";
import { getProject } from "@/lib/db/projects";
import type { ProjectRouteContext } from "@/lib/api/action-route";
export async function GET(request: Request, context: ProjectRouteContext) {
  const id = correlationId(request);
  try {
    const { projectId } = await context.params;
    return ok((await getProject(projectId)).prdVersions, id);
  } catch (error) {
    return routeError(error, id);
  }
}
