import type { JiraWorkItem } from "@/lib/schemas";
import {
  buildJiraDryRun,
  InMemoryJiraPublicationStore,
  type JiraAdapter,
  type JiraDryRun,
  type JiraPublicationRequest,
  type JiraPublicationResult,
  type JiraPublicationStore,
  validatePublicationGuard,
} from "./adapter";
import { orderJiraParentFirst } from "./hierarchy";

export class MockJiraAdapter implements JiraAdapter {
  readonly name = "MockJiraAdapter";
  readonly configured = true;

  constructor(
    readonly writeEnabled = false,
    private readonly store: JiraPublicationStore = new InMemoryJiraPublicationStore(),
  ) {}

  async dryRun(
    items: readonly JiraWorkItem[],
    projectKey: string,
  ): Promise<JiraDryRun> {
    return buildJiraDryRun(
      items,
      projectKey,
      this.configured,
      this.writeEnabled,
    );
  }

  async validateProject(
    projectKey: string,
  ): Promise<{ valid: boolean; issue?: string }> {
    return /^[A-Z][A-Z0-9_]{1,19}$/.test(projectKey)
      ? { valid: true }
      : { valid: false, issue: "Jira project key is invalid." };
  }

  async publish(
    request: JiraPublicationRequest,
  ): Promise<JiraPublicationResult> {
    const prior = await this.store.get(request.idempotencyReference);
    if (prior) return { ...prior, replayed: true };
    const issues = validatePublicationGuard(request, this.writeEnabled);
    const project = await this.validateProject(request.projectKey);
    if (!project.valid && project.issue) issues.push(project.issue);
    if (issues.length) {
      return {
        status: "Blocked",
        idempotencyReference: request.idempotencyReference,
        replayed: false,
        items: [],
        issues,
      };
    }
    const result: JiraPublicationResult = {
      status: "Published",
      idempotencyReference: request.idempotencyReference,
      replayed: false,
      issues: [],
      items: orderJiraParentFirst(request.items).map((item, index) => ({
        externalId: item.externalId,
        success: true,
        jiraId: String(10_000 + index),
        jiraKey: `${request.projectKey}-${100 + index}`,
        error: null,
      })),
    };
    await this.store.save(result);
    return result;
  }
}
