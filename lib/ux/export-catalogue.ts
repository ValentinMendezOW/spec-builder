import { artifactLabel, downstreamDeliveryEnabled } from "@/lib/product-scope";
import { interfaceText } from "@/lib/ux/interface-copy";
import type { UiLanguage } from "@/lib/ux/language";

export const exportItems = [
  {
    kind: "analysis-docx",
    title: "Analysis Document",
    description:
      "Enhanced functional analysis with requirements, decisions, open questions, evidence and approval record",
    format: "DOCX",
    group: "ANALYSIS",
  },
  {
    kind: "analysis-pdf",
    title: "Analysis Document",
    description:
      "Enhanced functional analysis with requirements, decisions, open questions, evidence and approval record",
    format: "PDF",
    group: "ANALYSIS",
  },
  {
    kind: "prd-markdown",
    title: `${artifactLabel} in Markdown`,
    description: "Portable, readable source document",
    format: "MD",
    group: artifactLabel,
  },
  {
    kind: "prd-docx",
    title: `${artifactLabel} in DOCX`,
    description: "Review-ready document with source appendix",
    format: "DOCX",
    group: artifactLabel,
  },
  {
    kind: "prd-html",
    title: `Print-friendly ${artifactLabel}`,
    description: "Accessible HTML for browser or PDF print",
    format: "HTML",
    group: artifactLabel,
  },
  {
    kind: "canonical-json",
    title: `Structured ${artifactLabel} JSON`,
    description: `Structured ${artifactLabel} data file`,
    format: "JSON",
    group: "DATA",
  },
  {
    kind: "traceability-csv",
    title: "Requirement traceability",
    description: "Requirement-to-source mapping",
    format: "CSV",
    group: "DATA",
  },
  {
    kind: "technical-annex-markdown",
    title: "Technical requirements annex",
    description:
      "BRD-derived systems, integrations, controls, acceptance criteria, and exact source links",
    format: "MD",
    group: "TECHNICAL",
  },
  {
    kind: "jira-csv",
    title: "Jira import CSV",
    description: "Jira import ordered by epic and story",
    format: "CSV",
    group: "JIRA",
  },
  {
    kind: "jira-api-json",
    title: "Jira API payload",
    description: "ADF-formatted issue payload preview",
    format: "JSON",
    group: "JIRA",
  },
  {
    kind: "quality-json",
    title: "Quality report data",
    description: "Metrics, calculations, and findings",
    format: "JSON",
    group: "ASSURANCE",
  },
  {
    kind: "quality-html",
    title: "Readable quality report",
    description: "Human-readable review package",
    format: "HTML",
    group: "ASSURANCE",
  },
  {
    kind: "audit-json",
    title: "Audit history",
    description: "Workflow events and correlation IDs",
    format: "JSON",
    group: "ASSURANCE",
  },
  {
    kind: "run-metrics-csv",
    title: "Run metrics",
    description: "Token, cost, latency, and outcome data",
    format: "CSV",
    group: "ASSURANCE",
  },
];

/** Search exactly the translated fields shown on screen; transport kinds stay stable. */
export function localizedExportCatalogue(language: UiLanguage) {
  return exportItems
    .filter(
      (item) =>
        (downstreamDeliveryEnabled || item.group !== "JIRA") &&
        (downstreamDeliveryEnabled ||
          !["canonical-json", "quality-json"].includes(item.kind)),
    )
    .map((item) => ({
      ...item,
      title: interfaceText(language, item.title),
      description: interfaceText(language, item.description),
      group: interfaceText(language, item.group),
    }));
}
export function normalizeInterfaceSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .trim();
}
export function matchingExports(language: UiLanguage, query: string) {
  const needle = normalizeInterfaceSearch(query);
  return localizedExportCatalogue(language).filter((item) =>
    normalizeInterfaceSearch(
      [item.title, item.description, item.group, item.format].join(" "),
    ).includes(needle),
  );
}
