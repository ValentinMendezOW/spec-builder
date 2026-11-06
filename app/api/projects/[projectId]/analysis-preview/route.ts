import { correlationId, fail, ok, routeError } from "@/lib/api/http";
import { getProject } from "@/lib/db/projects";
import { composeAnalysisDocument } from "@/lib/exports/analysis-document";
import { AnalysisPreviewSchema } from "@/lib/exports/analysis-preview-contract";

/** Same stored content as downloads, without manufacturing an export or approval. */
export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const id = correlationId(request);
  try {
    const { projectId } = await context.params;
    const project = await getProject(projectId);
    if (!project.prd)
      return fail(
        {
          code: "CONFLICT",
          message: "Generate a document before previewing the analysis.",
        },
        id,
        409,
      );
    const response = ok(
      AnalysisPreviewSchema.parse(composeAnalysisDocument(project)),
      id,
    );
    response.headers.set("cache-control", "no-store");
    return response;
  } catch (error) {
    return routeError(error, id);
  }
}
