import type { Approval, JiraWorkItem } from "@/lib/schemas";
import { toJiraApiPayload, type JiraApiCreatePayload } from "./conversion";
import { orderJiraParentFirst, validateJiraHierarchy } from "./hierarchy";

export const MAX_JIRA_PUBLICATION_ITEMS = 1_000;

export type JiraDryRun = {
  valid: boolean;
  projectKey: string;
  configured: boolean;
  writeEnabled: boolean;
  orderedExternalIds: string[];
  payloads: Array<{ externalId: string; payload: JiraApiCreatePayload }>;
  issues: string[];
};

export type JiraPublicationRequest = {
  projectKey: string;
  items: readonly JiraWorkItem[];
  prdApproved: boolean;
  approval: Approval | null;
  secondConfirmation: boolean;
  idempotencyReference: string;
};

export type JiraPublicationItemResult = {
  externalId: string;
  success: boolean;
  jiraId: string | null;
  jiraKey: string | null;
  error: string | null;
};

export type JiraPublicationResult = {
  status: "Published" | "Partial failure" | "Blocked";
  idempotencyReference: string;
  replayed: boolean;
  items: JiraPublicationItemResult[];
  issues: string[];
};

export interface JiraAdapter {
  readonly name: string;
  readonly configured: boolean;
  readonly writeEnabled: boolean;
  dryRun(
    items: readonly JiraWorkItem[],
    projectKey: string,
  ): Promise<JiraDryRun>;
  validateProject(
    projectKey: string,
  ): Promise<{ valid: boolean; issue?: string }>;
  publish(request: JiraPublicationRequest): Promise<JiraPublicationResult>;
}

export interface JiraPublicationStore {
  get(idempotencyReference: string): Promise<JiraPublicationResult | null>;
  save(result: JiraPublicationResult): Promise<void>;
}

export class InMemoryJiraPublicationStore implements JiraPublicationStore {
  readonly #results = new Map<string, JiraPublicationResult>();

  async get(reference: string): Promise<JiraPublicationResult | null> {
    const result = this.#results.get(reference);
    return result ? structuredClone(result) : null;
  }

  async save(result: JiraPublicationResult): Promise<void> {
    this.#results.set(result.idempotencyReference, structuredClone(result));
  }
}

export function buildJiraDryRun(
  items: readonly JiraWorkItem[],
  projectKey: string,
  configured: boolean,
  writeEnabled: boolean,
): JiraDryRun {
  const issues = validateJiraHierarchy(items);
  if (items.length === 0)
    issues.push("At least one Jira work item is required.");
  if (items.length > MAX_JIRA_PUBLICATION_ITEMS)
    issues.push(
      `Jira publication is limited to ${MAX_JIRA_PUBLICATION_ITEMS} work items per confirmed operation.`,
    );
  if (!/^[A-Z][A-Z0-9_]{1,19}$/.test(projectKey))
    issues.push("Jira project key is invalid.");
  if (!configured)
    issues.push(
      "Jira credentials are not configured; dry-run payload remains available.",
    );
  if (!writeEnabled) issues.push("Jira writes are disabled by configuration.");
  let ordered: JiraWorkItem[] = [];
  try {
    ordered = orderJiraParentFirst(items);
  } catch (error) {
    if (error instanceof Error && !issues.includes(error.message))
      issues.push(error.message);
  }
  return {
    valid: !issues.some((issue) =>
      /invalid|missing|empty|duplicate|cycle|cannot|must have|required|limited/i.test(
        issue,
      ),
    ),
    projectKey,
    configured,
    writeEnabled,
    orderedExternalIds: ordered.map((item) => item.externalId),
    payloads: ordered.map((item) => ({
      externalId: item.externalId,
      payload: toJiraApiPayload(
        item,
        projectKey,
        item.parentExternalId ?? undefined,
      ),
    })),
    issues,
  };
}

export function validatePublicationGuard(
  request: JiraPublicationRequest,
  writeEnabled: boolean,
): string[] {
  const issues: string[] = [];
  if (request.items.length === 0)
    issues.push("At least one Jira work item is required.");
  if (request.items.length > MAX_JIRA_PUBLICATION_ITEMS)
    issues.push(
      `Jira publication is limited to ${MAX_JIRA_PUBLICATION_ITEMS} work items per confirmed operation.`,
    );
  if (!writeEnabled) issues.push("JIRA_WRITE_ENABLED is false.");
  if (!request.prdApproved)
    issues.push("The canonical PRD is not human-approved.");
  if (
    !request.approval ||
    request.approval.actorType !== "Human" ||
    request.approval.artifactType !== "Jira publication"
  ) {
    issues.push("A fresh human Jira-publication approval is required.");
  }
  if (!request.secondConfirmation)
    issues.push("The explicit second confirmation was not provided.");
  if (!/^[A-Za-z0-9._:-]{8,160}$/.test(request.idempotencyReference.trim()))
    issues.push("A stable 8-160 character idempotency reference is required.");
  if (request.items.some((item) => item.humanApprovalStatus !== "Approved")) {
    issues.push(
      "Every Jira work item must be human-approved before publication.",
    );
  }
  issues.push(...validateJiraHierarchy(request.items));
  return issues;
}
