import { generateCanonicalExports } from "@/lib/exports";
import { correlationId, ok, routeError } from "@/lib/api/http";
import { getProject } from "@/lib/db/projects";
import type { ProjectRouteContext } from "@/lib/api/action-route";

export async function POST(request: Request, context: ProjectRouteContext) {
  const id = correlationId(request);
  try {
    const { projectId } = await context.params;
    const exports = await generateCanonicalExports(
      await getProject(projectId),
      new Date().toISOString(),
    );
    return ok(
      exports.map(({ filename, mimeType, content }) => ({
        filename,
        mimeType,
        byteSize:
          typeof content === "string"
            ? Buffer.byteLength(content)
            : content.byteLength,
      })),
      id,
    );
  } catch (error) {
    return routeError(error, id);
  }
}
