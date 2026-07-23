import type { JiraWorkItem } from "@/lib/schemas";

export class JiraHierarchyError extends Error {
  constructor(public readonly issues: string[]) {
    super(issues.join(" "));
    this.name = "JiraHierarchyError";
  }
}

export function validateJiraHierarchy(
  items: readonly JiraWorkItem[],
): string[] {
  const issues: string[] = [];
  const byId = new Map<string, JiraWorkItem>();
  for (const item of items) {
    if (byId.has(item.externalId))
      issues.push(`Duplicate work item ID ${item.externalId}.`);
    byId.set(item.externalId, item);
    if (!item.summary.trim())
      issues.push(`${item.externalId} has an empty Summary.`);
  }
  for (const item of items) {
    if (!item.parentExternalId) {
      if (item.workType === "Subtask")
        issues.push(`Subtask ${item.externalId} requires a parent.`);
      continue;
    }
    const parent = byId.get(item.parentExternalId);
    if (!parent) {
      issues.push(
        `${item.externalId} references missing parent ${item.parentExternalId}.`,
      );
      continue;
    }
    if (item.workType === "Epic")
      issues.push(`Epic ${item.externalId} cannot have a parent.`);
    if (
      item.workType === "Subtask" &&
      !["Story", "Task"].includes(parent.workType)
    ) {
      issues.push(
        `Subtask ${item.externalId} must have a Story or Task parent.`,
      );
    }
    if (
      ["Story", "Task"].includes(item.workType) &&
      parent.workType !== "Epic"
    ) {
      issues.push(
        `${item.workType} ${item.externalId} must have an Epic parent.`,
      );
    }
  }
  return issues;
}

export function orderJiraParentFirst(
  items: readonly JiraWorkItem[],
): JiraWorkItem[] {
  const issues = validateJiraHierarchy(items);
  if (issues.length) throw new JiraHierarchyError(issues);

  const byId = new Map(items.map((item) => [item.externalId, item]));
  const ordered: JiraWorkItem[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (item: JiraWorkItem) => {
    if (visited.has(item.externalId)) return;
    if (visiting.has(item.externalId))
      throw new JiraHierarchyError([`Cycle detected at ${item.externalId}.`]);
    visiting.add(item.externalId);
    if (item.parentExternalId) {
      const parent = byId.get(item.parentExternalId);
      if (parent) visit(parent);
    }
    visiting.delete(item.externalId);
    visited.add(item.externalId);
    ordered.push(item);
  };

  for (const item of items) visit(item);
  return ordered;
}

export function jiraHierarchyDepth(
  item: JiraWorkItem,
  items: readonly JiraWorkItem[],
): number {
  const byId = new Map(
    items.map((candidate) => [candidate.externalId, candidate]),
  );
  const seen = new Set<string>();
  let depth = 0;
  let current = item;
  while (current.parentExternalId) {
    if (seen.has(current.externalId))
      throw new JiraHierarchyError([
        `Cycle detected at ${current.externalId}.`,
      ]);
    seen.add(current.externalId);
    const parent = byId.get(current.parentExternalId);
    if (!parent)
      throw new JiraHierarchyError([
        `${current.externalId} references missing parent ${current.parentExternalId}.`,
      ]);
    depth += 1;
    current = parent;
  }
  return depth;
}
