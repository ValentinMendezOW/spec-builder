import {
  generateCanonicalExports,
  qualityReportForExport,
  safeExportBasename,
  type GeneratedExport,
} from "@/lib/exports";
import { correlationId, routeError } from "@/lib/api/http";
import { getProject } from "@/lib/db/projects";
import { artifactSlug } from "@/lib/product-scope";

type Context = { params: Promise<{ projectId: string; kind: string }> };

const suffixes: Record<string, string> = {
  "analysis-docx": "-analysis-document.docx",
  "analysis-pdf": "-analysis-document.pdf",
  "prd-markdown": `-${artifactSlug}.md`,
  "prd-docx": `-${artifactSlug}.docx`,
  "prd-html": `-${artifactSlug}.html`,
  "technical-annex-markdown": "-technical-requirements-annex.md",
  "canonical-json": `-canonical-${artifactSlug}.json`,
  "traceability-csv": "-traceability.csv",
  "jira-csv": "-jira-import.csv",
  "jira-api-json": "-jira-api-payload.json",
  "quality-json": "-quality-report.json",
  "audit-json": "-audit-history.json",
  "run-metrics-csv": "-run-metrics.csv",
  "jira-manifest": "-jira-import-manifest.json",
  "jira-field-mapping": "-jira-field-mapping-example.json",
};

function qualityHtml(projectName: string, quality: unknown): GeneratedExport {
  const base = safeExportBasename(projectName);
  const escaped = JSON.stringify(quality, null, 2)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return {
    filename: `${base}-quality-report.html`,
    mimeType: "text/html; charset=utf-8",
    content: `<!doctype html><html lang="en"><meta charset="utf-8"><title>SpecBuilder quality report</title><style>body{font:16px system-ui;max-width:960px;margin:3rem auto;padding:0 1rem;color:#16263d}pre{white-space:pre-wrap;background:#f3f6f8;padding:1.5rem;border-radius:.75rem}</style><h1>${projectName.replaceAll("<", "&lt;")}: quality report</h1><p>Component metrics are shown with their numerator, denominator, calculation, status, and related findings.</p><pre>${escaped}</pre></html>`,
  };
}

export async function GET(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    const { projectId, kind } = await context.params;
    const project = await getProject(projectId);
    const exports = await generateCanonicalExports(
      project,
      new Date().toISOString(),
      kind,
    );
    const selected =
      kind === "quality-html"
        ? qualityHtml(
            project.metadata.name,
            project.qualityReport
              ? qualityReportForExport(project.qualityReport)
              : null,
          )
        : exports.find((item) =>
            item.filename.endsWith(suffixes[kind] ?? "\0"),
          );
    if (!selected)
      throw Object.assign(new Error(`Export ${kind} is not supported.`), {
        code: "NOT_FOUND",
      });
    const body =
      typeof selected.content === "string"
        ? selected.content
        : Buffer.from(selected.content);
    return new Response(body, {
      headers: {
        "content-type": selected.mimeType,
        "content-disposition": `attachment; filename="${selected.filename}"`,
        "cache-control": "no-store",
        "x-correlation-id": id,
      },
    });
  } catch (error) {
    return routeError(error, id);
  }
}
