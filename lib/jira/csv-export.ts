import type { JiraWorkItem } from "@/lib/schemas";
import { parseCsvRows, rowsToCsv } from "@/lib/exports/csv";
import { redactSensitiveValue } from "@/lib/security";
import { orderJiraParentFirst } from "./hierarchy";

export const JIRA_CSV_SCHEMA_VERSION = "1.0";

export const JIRA_CSV_COLUMN_KEYS = [
  "externalId",
  "workType",
  "parentExternalId",
  "summary",
  "description",
  "priority",
  "component",
  "labels",
  "acceptanceCriteria",
  "sourceRequirementIds",
  "dependencies",
  "nonFunctionalRequirements",
  "openQuestions",
  "reviewStatus",
] as const;

export type JiraCsvColumnKey = (typeof JIRA_CSV_COLUMN_KEYS)[number];
export type JiraCsvColumn = { key: JiraCsvColumnKey; header: string };

export const DEFAULT_JIRA_CSV_COLUMNS: readonly JiraCsvColumn[] = [
  { key: "externalId", header: "Work item ID" },
  { key: "workType", header: "Work type" },
  { key: "parentExternalId", header: "Parent" },
  { key: "summary", header: "Summary" },
  { key: "description", header: "Description" },
  { key: "priority", header: "Priority" },
  { key: "component", header: "Component" },
  { key: "labels", header: "Labels" },
  { key: "acceptanceCriteria", header: "Acceptance Criteria" },
  { key: "sourceRequirementIds", header: "Source Requirement IDs" },
  { key: "dependencies", header: "Dependencies" },
  { key: "nonFunctionalRequirements", header: "Non-functional Requirements" },
  { key: "openQuestions", header: "Open Questions" },
  { key: "reviewStatus", header: "AI Review Status" },
];

export type JiraCsvExportOptions = {
  columns?: readonly JiraCsvColumn[];
  embedAcceptanceCriteriaInDescription?: boolean;
  exportedAt: string;
  filenameBase?: string;
};

export type JiraCsvManifest = {
  schemaVersion: typeof JIRA_CSV_SCHEMA_VERSION;
  exportedAt: string;
  encoding: "UTF-8 with BOM";
  filename: string;
  rowCount: number;
  columns: string[];
  parentMapping: "Stable temporary IDs; parents precede children";
};

function cellValue(
  item: JiraWorkItem,
  key: JiraCsvColumnKey,
  embedAcceptance: boolean,
): string {
  if (key === "description") {
    const description =
      embedAcceptance && item.acceptanceCriteria.length
        ? `${item.description}\n\nAcceptance Criteria:\n${item.acceptanceCriteria.map((criterion) => `- ${criterion}`).join("\n")}`
        : item.description;
    return redactSensitiveValue(description);
  }
  const value = item[key];
  return redactSensitiveValue(
    Array.isArray(value) ? value.join("\n") : (value ?? ""),
  );
}

export function validateJiraCsv(csv: string): string[] {
  let rows: string[][];
  try {
    rows = parseCsvRows(csv);
  } catch (error) {
    return [
      error instanceof Error ? error.message : "CSV could not be parsed.",
    ];
  }
  const header = rows[0] ?? [];
  const issues: string[] = [];
  const summaryIndex = header.indexOf("Summary");
  const idIndex = header.indexOf("Work item ID");
  const parentIndex = header.indexOf("Parent");
  if (summaryIndex < 0) issues.push("Summary column is required.");
  if (idIndex < 0) issues.push("Work item ID column is required.");
  const seen = new Set<string>();
  for (const [index, row] of rows.slice(1).entries()) {
    const rowNumber = index + 2;
    if (row.length !== header.length)
      issues.push(
        `Row ${rowNumber} has ${row.length} cells; expected ${header.length}.`,
      );
    if (summaryIndex >= 0 && !(row[summaryIndex] ?? "").trim())
      issues.push(`Row ${rowNumber} has an empty Summary.`);
    const id = idIndex >= 0 ? (row[idIndex] ?? "") : "";
    if (id && seen.has(id))
      issues.push(`Row ${rowNumber} repeats Work item ID ${id}.`);
    if (parentIndex >= 0) {
      const parent = row[parentIndex] ?? "";
      if (parent && !seen.has(parent))
        issues.push(
          `Row ${rowNumber} references parent ${parent} before it appears.`,
        );
    }
    if (id) seen.add(id);
  }
  return issues;
}

export function createJiraCsvExport(
  items: readonly JiraWorkItem[],
  options: JiraCsvExportOptions,
): {
  csv: string;
  manifest: JiraCsvManifest;
  fieldMappingExample: Record<string, string>;
  previewRows: string[][];
} {
  const columns = options.columns ?? DEFAULT_JIRA_CSV_COLUMNS;
  if (
    !columns.some(
      (column) => column.key === "summary" && column.header === "Summary",
    )
  ) {
    throw new Error(
      "The Jira CSV configuration must include a column named Summary.",
    );
  }
  if (
    !columns.some(
      (column) =>
        column.key === "externalId" && column.header === "Work item ID",
    )
  ) {
    throw new Error(
      "The Jira CSV configuration must include a column named Work item ID.",
    );
  }
  const headerSet = new Set<string>();
  for (const column of columns) {
    if (!column.header.trim())
      throw new Error(`Column ${column.key} has an empty header.`);
    if (headerSet.has(column.header))
      throw new Error(`Duplicate CSV header ${column.header}.`);
    headerSet.add(column.header);
  }
  const embedAcceptance =
    options.embedAcceptanceCriteriaInDescription ??
    !columns.some((column) => column.key === "acceptanceCriteria");
  const ordered = orderJiraParentFirst(items);
  const rows = [
    columns.map((column) => column.header),
    ...ordered.map((item) =>
      columns.map((column) => cellValue(item, column.key, embedAcceptance)),
    ),
  ];
  const csv = rowsToCsv(rows);
  const validationIssues = validateJiraCsv(csv);
  if (validationIssues.length)
    throw new Error(
      `Generated Jira CSV failed validation: ${validationIssues.join(" ")}`,
    );
  if (Number.isNaN(Date.parse(options.exportedAt)))
    throw new Error("A valid export timestamp is required.");
  const filenameBase =
    (options.filenameBase ?? "jira-import").replace(/[^A-Za-z0-9._-]+/g, "-") ||
    "jira-import";
  return {
    csv,
    manifest: {
      schemaVersion: JIRA_CSV_SCHEMA_VERSION,
      exportedAt: options.exportedAt,
      encoding: "UTF-8 with BOM",
      filename: `${filenameBase}.csv`,
      rowCount: ordered.length,
      columns: columns.map((column) => column.header),
      parentMapping: "Stable temporary IDs; parents precede children",
    },
    fieldMappingExample: Object.fromEntries(
      columns.map((column) => [column.header, column.header]),
    ),
    previewRows: rows.slice(0, 6),
  };
}
