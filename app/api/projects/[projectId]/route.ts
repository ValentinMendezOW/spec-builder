import {
  assertTrustedMutationOrigin,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import { deleteProject, getProject } from "@/lib/db/projects";
import {
  publicProject,
  withProjectMutationLock,
} from "@/lib/api/project-service";

type Context = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    const { projectId } = await context.params;
    return ok(publicProject(await getProject(projectId)), id);
  } catch (error) {
    return routeError(error, id);
  }
}

export async function DELETE(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    assertTrustedMutationOrigin(request);
    const { projectId } = await context.params;
    await withProjectMutationLock(projectId, (canonicalProjectId) =>
      deleteProject(canonicalProjectId),
    );
    return ok({ deleted: true }, id);
  } catch (error) {
    return routeError(error, id);
  }
}
