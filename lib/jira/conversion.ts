import type { JiraWorkItem, PRDDocument, Requirement } from "@/lib/schemas";
import { redactSensitiveValue } from "@/lib/security";
import { textToAdf, type AdfDocument } from "./adf";

export type JiraConversionOptions = {
  requireApprovedPrd?: boolean;
  component?: string | null;
};

export function jiraIssueTypeName(workType: JiraWorkItem["workType"]): string {
  return workType === "Subtask" ? "Sub-task" : workType;
}

function requirementDescription(requirement: Requirement): string {
  const sources = requirement.sourceReferences.length
    ? requirement.sourceReferences
        .map((reference) => `${reference.documentId}/${reference.chunkId}`)
        .join(", ")
    : "INFERRED: no supporting source";
  return [
    requirement.requirementStatement,
    "",
    `Rationale: ${requirement.rationale}`,
    `Canonical requirement: ${requirement.requirementId}`,
    `Source evidence: ${sources}`,
  ].join("\n");
}

export function convertPrdToJira(
  prd: PRDDocument,
  options: JiraConversionOptions = {},
): JiraWorkItem[] {
  if (
    (options.requireApprovedPrd ?? true) &&
    (prd.status !== "Approved" || !prd.approval)
  ) {
    throw new Error(
      "Jira work items can only be generated from a human-approved canonical PRD.",
    );
  }
  const groupNames = [
    ...new Set(
      prd.requirements.map((requirement) => requirement.proposedJiraGrouping),
    ),
  ].sort();
  const groupIds = new Map(
    groupNames.map((name, index) => [
      name,
      `EPIC-${String(index + 1).padStart(3, "0")}`,
    ]),
  );
  const items: JiraWorkItem[] = groupNames.map((name) => {
    const requirements = prd.requirements.filter(
      (requirement) => requirement.proposedJiraGrouping === name,
    );
    return {
      externalId: groupIds.get(name) ?? "EPIC-000",
      workType: "Epic",
      parentExternalId: null,
      summary: name,
      description: `Delivery grouping generated from canonical PRD ${prd.documentId} version ${prd.version}.`,
      priority: requirements.some(
        (requirement) => requirement.priority === "Critical",
      )
        ? "Critical"
        : "High",
      labels: ["ai-generated", "human-review-required"],
      component: options.component ?? null,
      sourceRequirementIds: requirements.map(
        (requirement) => requirement.requirementId,
      ),
      acceptanceCriteria: [],
      dependencies: [
        ...new Set(
          requirements.flatMap((requirement) => requirement.dependencies),
        ),
      ],
      nonFunctionalRequirements: requirements
        .filter((requirement) => requirement.category !== "Functional")
        .map((requirement) => requirement.requirementStatement),
      openQuestions: [
        ...new Set(
          requirements.flatMap((requirement) => requirement.openQuestions),
        ),
      ],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    };
  });

  prd.requirements.forEach((requirement, index) => {
    items.push({
      externalId: `STORY-${String(index + 1).padStart(3, "0")}`,
      workType: "Story",
      parentExternalId: groupIds.get(requirement.proposedJiraGrouping) ?? null,
      summary: requirement.title,
      description: requirementDescription(requirement),
      priority: requirement.priority,
      labels: [
        "ai-generated",
        "human-review-required",
        requirement.category.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      ],
      component: options.component ?? null,
      sourceRequirementIds: [requirement.requirementId],
      acceptanceCriteria: requirement.acceptanceCriteria.map(
        (criterion) => criterion.statement,
      ),
      dependencies: requirement.dependencies,
      nonFunctionalRequirements:
        requirement.category === "Functional"
          ? []
          : [requirement.requirementStatement],
      openQuestions: requirement.openQuestions,
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    });
  });
  return items;
}

export type JiraApiCreatePayload = {
  fields: {
    project: { key: string };
    issuetype: { name: string };
    summary: string;
    description: AdfDocument;
    priority: { name: string };
    labels: string[];
    components?: Array<{ name: string }>;
    parent?: { key: string };
  };
  properties: Array<{
    key: "specbuilder.external-id" | "specbuilder.requirement-ids";
    value: string | string[];
  }>;
};

export function toJiraApiPayload(
  item: JiraWorkItem,
  projectKey: string,
  parentKey?: string,
): JiraApiCreatePayload {
  const acceptance = item.acceptanceCriteria.length
    ? `\n\nAcceptance criteria:\n${item.acceptanceCriteria.map((criterion) => `- ${criterion}`).join("\n")}`
    : "";
  const fields: JiraApiCreatePayload["fields"] = {
    project: { key: projectKey },
    issuetype: { name: jiraIssueTypeName(item.workType) },
    summary: redactSensitiveValue(item.summary),
    description: textToAdf(
      redactSensitiveValue(`${item.description}${acceptance}`),
    ),
    priority: { name: item.priority },
    labels: item.labels.map(redactSensitiveValue),
  };
  if (item.component)
    fields.components = [{ name: redactSensitiveValue(item.component) }];
  if (parentKey) fields.parent = { key: parentKey };
  return {
    fields,
    properties: [
      { key: "specbuilder.external-id", value: item.externalId },
      { key: "specbuilder.requirement-ids", value: item.sourceRequirementIds },
    ],
  };
}
