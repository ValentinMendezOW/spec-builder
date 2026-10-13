import type { CanonicalProject, QualityReport } from "@/lib/schemas";
import {
  downstreamDeliveryEnabled,
  visibleArtifactTitle,
} from "@/lib/product-scope";
import { rowsToCsv } from "./csv";

export function qualityReportForExport(report: QualityReport) {
  if (downstreamDeliveryEnabled) return report;
  return {
    reportId: report.reportId,
    projectId: report.projectId,
    generatedAt: report.generatedAt,
    compositePercent: report.compositePercent,
    approvalAllowed: report.approvalAllowed,
    sectionScores: report.sectionScores,
    metrics: report.metrics.filter(
      (metric) => !/\b(?:jira|epic|user stor(?:y|ies))\b/i.test(metric.label),
    ),
  };
}

export function traceabilityToCsv(project: CanonicalProject): string {
  const rows: unknown[][] = [
    [
      "Requirement ID",
      "Category",
      "Title",
      "Inference",
      "Document ID",
      "Chunk ID",
      "Page",
      "Section",
      "Authority",
      "Evidence",
    ],
  ];
  for (const requirement of project.prd?.requirements ?? []) {
    if (!requirement.sourceReferences.length) {
      rows.push([
        requirement.requirementId,
        requirement.category,
        requirement.title,
        "true",
        "",
        "",
        "",
        "",
        "",
        "INFERRED: no supporting source",
      ]);
      continue;
    }
    for (const reference of requirement.sourceReferences) {
      rows.push([
        requirement.requirementId,
        requirement.category,
        requirement.title,
        String(requirement.inference),
        reference.documentId,
        reference.chunkId,
        reference.pageNumber,
        reference.sectionHeading,
        reference.sourceAuthority,
        reference.shortEvidenceSnippet,
      ]);
    }
  }
  return rowsToCsv(rows);
}

export function qualityReportToMarkdown(report: QualityReport): string {
  const exported = qualityReportForExport(report);
  return [
    "# Quality report",
    "",
    `Generated: ${exported.generatedAt}`,
    `Composite indicator: ${exported.compositePercent}%`,
    `Approval allowed: ${exported.approvalAllowed ? "Yes" : "No"}`,
    "",
    "| Metric | Result | Status | Calculation |",
    "| --- | ---: | --- | --- |",
    ...exported.metrics.map(
      (metric) =>
        `| ${metric.label.replaceAll("|", "\\|")} | ${metric.numerator}/${metric.denominator} | ${metric.status} | ${metric.calculation.replaceAll("|", "\\|")} |`,
    ),
    "",
  ].join("\n");
}

export function auditHistoryToJson(project: CanonicalProject): string {
  const events = project.auditEvents
    .filter(
      (event) =>
        downstreamDeliveryEnabled ||
        !/\b(?:jira|epic|user stor(?:y|ies))\b/i.test(
          `${event.previousState ?? ""} ${event.newState ?? ""} ${event.reason}`,
        ),
    )
    .map((event) => ({
      ...event,
      reason: visibleArtifactTitle(event.reason),
    }));
  return `${JSON.stringify({ schemaVersion: project.schemaVersion, projectId: project.metadata.projectId, events }, null, 2)}\n`;
}

export function runMetricsToCsv(project: CanonicalProject): string {
  return rowsToCsv([
    [
      "Usage ID",
      "Run ID",
      "Workflow Step",
      "Model",
      "Prompt Version",
      "Input Tokens",
      "Cached Input Tokens",
      "Output Tokens",
      "Reasoning Tokens",
      "Total Tokens",
      "Latency ms",
      "Retry Count",
      "Outcome",
      "Estimated Cost",
      "Currency",
      "Simulated",
    ],
    ...project.modelUsage
      .filter(
        (usage) => downstreamDeliveryEnabled || usage.workflowStep !== "jira",
      )
      .map((usage) => [
        usage.usageId,
        usage.runId,
        usage.workflowStep,
        usage.model,
        usage.promptVersion,
        usage.inputTokens,
        usage.cachedInputTokens,
        usage.outputTokens,
        usage.reasoningTokens,
        usage.totalTokens,
        usage.latencyMs,
        usage.retryCount,
        usage.outcome,
        usage.estimatedCost,
        usage.currency,
        usage.simulated,
      ]),
  ]);
}
