import { assertCanonicalExportApproval } from "@/lib/workflow/export-approval";
import type { CanonicalProject } from "@/lib/schemas";
import {
  activeTemplateId,
  artifactSlug,
  downstreamDeliveryEnabled,
  visibleArtifactTitle,
  visibleSectionTitle,
} from "@/lib/product-scope";
import {
  createJiraCsvExport,
  orderJiraParentFirst,
  toJiraApiPayload,
} from "@/lib/jira";
import { prdToDocx } from "./docx";
import { composeAnalysisDocument } from "./analysis-document";
import { analysisToDocx } from "./analysis-docx";
import { analysisToPdf } from "./analysis-pdf";
import {
  prdToHtml,
  prdToMarkdown,
  prdToTechnicalRequirementsAnnexMarkdown,
} from "./prd";
import {
  auditHistoryToJson,
  qualityReportForExport,
  qualityReportToMarkdown,
  runMetricsToCsv,
  traceabilityToCsv,
} from "./reports";

export type GeneratedExport = {
  filename: string;
  mimeType: string;
  content: string | Uint8Array;
};

export function safeExportBasename(value: string): string {
  return (
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 80) || "specbuilder-project"
  );
}

export async function generateCanonicalExports(
  project: CanonicalProject,
  exportedAt: string,
  requestedKind?: string,
): Promise<GeneratedExport[]> {
  assertCanonicalExportApproval(project);
  const prd = project.prd;
  if (!prd)
    throw new Error(
      `A canonical ${artifactSlug.toUpperCase()} is required for export.`,
    );
  const artifact = {
    ...prd,
    title: visibleArtifactTitle(prd.title),
    templateId: activeTemplateId,
    sections: prd.sections.map((section) => ({
      ...section,
      title: visibleSectionTitle(section.title),
      content: visibleArtifactTitle(section.content),
    })),
  };
  const base = safeExportBasename(project.metadata.name);
  const analysisExports: GeneratedExport[] = [];
  if (
    !requestedKind ||
    requestedKind === "analysis-docx" ||
    requestedKind === "analysis-pdf"
  ) {
    const analysis = composeAnalysisDocument(project);
    if (!requestedKind || requestedKind === "analysis-docx")
      analysisExports.push({
        filename: `${base}-analysis-document.docx`,
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        content: await analysisToDocx(analysis),
      });
    if (!requestedKind || requestedKind === "analysis-pdf")
      analysisExports.push({
        filename: `${base}-analysis-document.pdf`,
        mimeType: "application/pdf",
        content: await analysisToPdf(analysis),
      });
    if (requestedKind) return analysisExports;
  }
  const jira = createJiraCsvExport(project.jiraWorkItems, {
    exportedAt,
    filenameBase: `${base}-jira-import`,
  });
  const orderedJira = orderJiraParentFirst(project.jiraWorkItems);
  const jiraPayload = orderedJira.map((item) => ({
    externalId: item.externalId,
    payload: toJiraApiPayload(
      item,
      project.metadata.jiraProjectKey ?? "DEMO",
      item.parentExternalId ?? undefined,
    ),
  }));
  const quality = project.qualityReport;
  const exportedQuality = quality ? qualityReportForExport(quality) : null;
  return [
    ...analysisExports,
    {
      filename: `${base}-${artifactSlug}.md`,
      mimeType: "text/markdown; charset=utf-8",
      content: prdToMarkdown(artifact),
    },
    {
      filename: `${base}-${artifactSlug}.docx`,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      content: await prdToDocx(artifact),
    },
    {
      filename: `${base}-${artifactSlug}.html`,
      mimeType: "text/html; charset=utf-8",
      content: prdToHtml(artifact),
    },
    {
      filename: `${base}-technical-requirements-annex.md`,
      mimeType: "text/markdown; charset=utf-8",
      content: prdToTechnicalRequirementsAnnexMarkdown(artifact),
    },
    ...(downstreamDeliveryEnabled
      ? [
          {
            filename: `${base}-canonical-${artifactSlug}.json`,
            mimeType: "application/json; charset=utf-8",
            content: `${JSON.stringify(artifact, null, 2)}\n`,
          },
        ]
      : []),
    {
      filename: `${base}-traceability.csv`,
      mimeType: "text/csv; charset=utf-8",
      content: traceabilityToCsv(project),
    },
    ...(downstreamDeliveryEnabled
      ? [
          {
            filename: jira.manifest.filename,
            mimeType: "text/csv; charset=utf-8",
            content: jira.csv,
          },
          {
            filename: `${base}-jira-api-payload.json`,
            mimeType: "application/json; charset=utf-8",
            content: `${JSON.stringify(jiraPayload, null, 2)}\n`,
          },
        ]
      : []),
    {
      filename: `${base}-quality-report.json`,
      mimeType: "application/json; charset=utf-8",
      content: `${JSON.stringify(exportedQuality, null, 2)}\n`,
    },
    {
      filename: `${base}-quality-report.md`,
      mimeType: "text/markdown; charset=utf-8",
      content: quality
        ? qualityReportToMarkdown(quality)
        : "# Quality report\n\nNot generated.\n",
    },
    {
      filename: `${base}-audit-history.json`,
      mimeType: "application/json; charset=utf-8",
      content: auditHistoryToJson(project),
    },
    {
      filename: `${base}-run-metrics.csv`,
      mimeType: "text/csv; charset=utf-8",
      content: runMetricsToCsv(project),
    },
    ...(downstreamDeliveryEnabled
      ? [
          {
            filename: `${base}-jira-import-manifest.json`,
            mimeType: "application/json; charset=utf-8",
            content: `${JSON.stringify(jira.manifest, null, 2)}\n`,
          },
          {
            filename: `${base}-jira-field-mapping-example.json`,
            mimeType: "application/json; charset=utf-8",
            content: `${JSON.stringify(jira.fieldMappingExample, null, 2)}\n`,
          },
        ]
      : []),
  ];
}
