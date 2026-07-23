import { type ProjectRouteContext } from "@/lib/api/action-route";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import { executeProjectAction, publicProject } from "@/lib/api/project-service";
import { JiraCloudAdapter } from "@/lib/jira";
export async function POST(request: Request, context: ProjectRouteContext) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { projectId } = await context.params;
    const project = await executeProjectAction(
      projectId,
      "JIRA_DRY_RUN",
      {},
      { correlationId: id },
    );
    const key =
      project.metadata.jiraProjectKey ?? process.env.JIRA_PROJECT_KEY ?? "DEMO";
    const dryRun = await JiraCloudAdapter.fromEnv().dryRun(
      project.jiraWorkItems,
      key,
    );
    return ok({ project: publicProject(project), dryRun }, id);
  } catch (error) {
    return routeError(error, id);
  }
}
