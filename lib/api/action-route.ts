import { requestActor } from "@/lib/api/request-actor";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import { executeProjectAction, publicProject } from "@/lib/api/project-service";
import { z } from "zod";

export type ProjectRouteContext = { params: Promise<{ projectId: string }> };

export async function optionalJson(
  request: Request,
): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.includes("application/json"))
    return {};
  const text = await request.text();
  if (!text) return {};
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("The request body must be a JSON object.");
  return value as Record<string, unknown>;
}

export async function actionRoute(
  request: Request,
  context: ProjectRouteContext,
  action: string,
  schema: z.ZodType<Record<string, unknown>> = z.object({}).strict(),
) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { projectId } = await context.params;
    const project = await executeProjectAction(
      projectId,
      action,
      schema.parse(await optionalJson(request)),
      { correlationId: id, actor: requestActor(request) },
    );
    return ok(publicProject(project), id);
  } catch (error) {
    return routeError(error, id);
  }
}
