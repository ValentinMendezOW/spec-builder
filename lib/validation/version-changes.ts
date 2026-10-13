import type { PRDDocument, PRDVersion, Requirement } from "@/lib/schemas";

export type RequirementVersionChange = {
  requirementId: string;
  kind: "Added" | "Changed" | "Removed";
  before: string;
  after: string;
  citationsChanged: boolean;
};
export type SectionVersionChange = {
  sectionId: string;
  title: string;
  kind: "Added" | "Changed" | "Removed";
  before: string;
  after: string;
  citationsChanged: boolean;
  requirementChanges: RequirementVersionChange[];
};

const same = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);
function readableContent(value: unknown): string {
  if (value === null || value === undefined) return "Not recorded";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value))
    return value.length
      ? value.map(readableContent).join("\n\n")
      : "None recorded";
  if (typeof value !== "object") return String(value);
  const labels: Record<string, string> = {
    requirementStatement: "Statement",
    sourceReferences: "Sources",
    shortEvidenceSnippet: "Evidence",
    sourceAuthority: "Authority",
    confidenceLabel: "Confidence",
    humanApprovalStatus: "Human approval",
    proposedJiraGrouping: "Delivery grouping",
  };
  return Object.entries(value)
    .map(([key, content]) => {
      const label =
        labels[key] ??
        key
          .replace(/Id$/, " ID")
          .replace(/([a-z])([A-Z])/g, "$1 $2")
          .replace(/^./, (letter) => letter.toUpperCase());
      return `${label}:${content !== null && typeof content === "object" ? "\n" : " "}${readableContent(content)}`;
    })
    .join("\n");
}
function requirementContent(requirement: Requirement | undefined): string {
  return requirement ? readableContent(requirement) : "";
}
function requirementChanges(
  before: PRDDocument | null,
  after: PRDDocument,
  ids: readonly string[],
): RequirementVersionChange[] {
  return [...new Set(ids)].flatMap((requirementId) => {
    const old = before?.requirements.find(
      (requirement) => requirement.requirementId === requirementId,
    );
    const current = after.requirements.find(
      (requirement) => requirement.requirementId === requirementId,
    );
    if (same(old, current)) return [];
    return [
      {
        requirementId,
        kind: !old
          ? ("Added" as const)
          : !current
            ? ("Removed" as const)
            : ("Changed" as const),
        before: requirementContent(old),
        after: requirementContent(current),
        citationsChanged: !same(
          old?.sourceReferences ?? [],
          current?.sourceReferences ?? [],
        ),
      },
    ];
  });
}
/** Snapshot comparisons never depend on model-authored change summaries. */
export function comparePrdVersions(
  previous: PRDVersion | null,
  current: PRDVersion,
): SectionVersionChange[] {
  const before = previous?.snapshot ?? null;
  const after = current.snapshot;
  const sectionIds = [
    ...new Set([
      ...(before?.sections.map((section) => section.sectionId) ?? []),
      ...after.sections.map((section) => section.sectionId),
    ]),
  ];
  const changes = sectionIds.flatMap((sectionId): SectionVersionChange[] => {
    const old = before?.sections.find(
      (section) => section.sectionId === sectionId,
    );
    const section = after.sections.find(
      (section) => section.sectionId === sectionId,
    );
    const requirements = requirementChanges(before, after, [
      ...(old?.requirementIds ?? []),
      ...(section?.requirementIds ?? []),
    ]);
    if (same(old, section) && !requirements.length) return [];
    return [
      {
        sectionId,
        title: section?.title ?? old?.title ?? sectionId,
        kind: !old ? "Added" : !section ? "Removed" : "Changed",
        before: old?.content ?? "",
        after: section?.content ?? "",
        citationsChanged: !same(
          old?.sourceReferences ?? [],
          section?.sourceReferences ?? [],
        ),
        requirementChanges: requirements,
      },
    ];
  });
  const assigned = new Set(
    changes.flatMap((change) =>
      change.requirementChanges.map((requirement) => requirement.requirementId),
    ),
  );
  const unassigned = requirementChanges(before, after, [
    ...(before?.requirements.map((requirement) => requirement.requirementId) ??
      []),
    ...after.requirements.map((requirement) => requirement.requirementId),
  ]).filter((change) => !assigned.has(change.requirementId));
  if (unassigned.length)
    changes.push({
      sectionId: "unassigned-requirements",
      title: "Requirements",
      kind: previous ? "Changed" : "Added",
      before: "",
      after: "",
      citationsChanged: unassigned.some((change) => change.citationsChanged),
      requirementChanges: unassigned,
    });
  const bodyGroups = [
    ["objectives", "Business objectives"],
    ["stakeholders", "Stakeholders"],
    ["userJourneys", "User journeys"],
    ["dependencies", "Dependencies"],
    ["risks", "Risks"],
    ["openQuestions", "Open questions"],
    ["decisions", "Decisions"],
    ["sourceAppendix", "Source appendix"],
  ] as const;
  const citations = (value: unknown): unknown[] => {
    if (Array.isArray(value)) return value.flatMap(citations);
    if (!value || typeof value !== "object") return [];
    return Object.entries(value).flatMap(([key, item]) =>
      key === "sourceReferences" ? [item] : citations(item),
    );
  };
  for (const [key, title] of bodyGroups) {
    const old = before?.[key] ?? [];
    const content = after[key];
    if (same(old, content)) continue;
    changes.push({
      sectionId: `canonical-${key}`,
      title,
      kind: previous ? "Changed" : "Added",
      before: before ? readableContent(old) : "",
      after: readableContent(content),
      citationsChanged:
        key === "sourceAppendix"
          ? !same(old, content)
          : !same(citations(old), citations(content)),
      requirementChanges: [],
    });
  }
  const details = (document: PRDDocument | null) =>
    document
      ? {
          title: document.title,
          language: document.language,
          templateId: document.templateId,
        }
      : null;
  if (!same(details(before), details(after)))
    changes.push({
      sectionId: "canonical-document-details",
      title: "Document details",
      kind: previous ? "Changed" : "Added",
      before: before ? readableContent(details(before)) : "",
      after: readableContent(details(after)),
      citationsChanged: false,
      requirementChanges: [],
    });
  return changes;
}
