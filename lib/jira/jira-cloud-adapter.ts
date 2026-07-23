import type { JiraWorkItem } from "@/lib/schemas";
import {
  buildJiraDryRun,
  InMemoryJiraPublicationStore,
  type JiraAdapter,
  type JiraDryRun,
  type JiraPublicationItemResult,
  type JiraPublicationRequest,
  type JiraPublicationResult,
  type JiraPublicationStore,
  validatePublicationGuard,
} from "./adapter";
import { jiraIssueTypeName, toJiraApiPayload } from "./conversion";
import { jiraHierarchyDepth, orderJiraParentFirst } from "./hierarchy";

export type JiraCloudAdapterOptions = {
  baseUrl?: string;
  email?: string;
  apiToken?: string;
  writeEnabled?: boolean;
  fetch?: typeof fetch;
  store?: JiraPublicationStore;
  audit?: (event: {
    action: string;
    outcome: string;
    idempotencyReference: string;
    itemCount: number;
  }) => void | Promise<void>;
};

type BulkCreateResponse = {
  issues?: Array<{ id?: string; key?: string }>;
  errors?: Array<{
    failedElementNumber?: number;
    status?: number;
    elementErrors?: Record<string, string>;
  }>;
};

type CreateMetadataField = {
  required?: boolean;
  hasDefaultValue?: boolean;
};

type CreateMetadataResponse = {
  projects?: Array<{
    key?: string;
    issuetypes?: Array<{
      name?: string;
      fields?: Record<string, CreateMetadataField>;
    }>;
  }>;
};

function chunks<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size)
    groups.push(items.slice(index, index + size));
  return groups;
}

function isSecureBaseUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function normalizedIssueType(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export class JiraCloudAdapter implements JiraAdapter {
  readonly name = "JiraCloudAdapter";
  readonly baseUrl?: string;
  readonly email?: string;
  readonly apiToken?: string;
  readonly writeEnabled: boolean;
  readonly #fetch: typeof fetch;
  readonly #store: JiraPublicationStore;
  readonly #audit?: JiraCloudAdapterOptions["audit"];

  constructor(options: JiraCloudAdapterOptions = {}) {
    if (typeof window !== "undefined") {
      throw new Error("JiraCloudAdapter is server-only.");
    }
    this.baseUrl = options.baseUrl?.replace(/\/$/, "");
    this.email = options.email;
    this.apiToken = options.apiToken;
    this.writeEnabled = options.writeEnabled ?? false;
    this.#fetch = options.fetch ?? fetch;
    this.#store = options.store ?? new InMemoryJiraPublicationStore();
    this.#audit = options.audit;
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): JiraCloudAdapter {
    return new JiraCloudAdapter({
      baseUrl: env.JIRA_BASE_URL,
      email: env.JIRA_EMAIL,
      apiToken: env.JIRA_API_TOKEN,
      writeEnabled: env.JIRA_WRITE_ENABLED?.toLowerCase() === "true",
    });
  }

  get configured(): boolean {
    return Boolean(
      isSecureBaseUrl(this.baseUrl) && this.email && this.apiToken,
    );
  }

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
    if (this.baseUrl && !isSecureBaseUrl(this.baseUrl)) {
      return {
        valid: false,
        issue: "Jira Cloud base URL must be a valid HTTPS URL.",
      };
    }
    if (!this.configured)
      return { valid: false, issue: "Jira credentials are not configured." };
    if (!/^[A-Z][A-Z0-9_]{1,19}$/.test(projectKey))
      return { valid: false, issue: "Jira project key is invalid." };
    try {
      const response = await this.#fetch(
        `${this.baseUrl}/rest/api/3/project/${encodeURIComponent(projectKey)}`,
        {
          method: "GET",
          headers: this.#headers(),
          signal: AbortSignal.timeout(15_000),
        },
      );
      return response.ok
        ? { valid: true }
        : {
            valid: false,
            issue: `Jira project validation failed with HTTP ${response.status}.`,
          };
    } catch {
      return {
        valid: false,
        issue: "Jira project validation failed without exposing credentials.",
      };
    }
  }

  async validateCreateMetadata(
    projectKey: string,
    items: readonly JiraWorkItem[],
  ): Promise<{ valid: boolean; issue?: string }> {
    if (!this.configured) {
      return { valid: false, issue: "Jira credentials are not configured." };
    }
    const issueTypes = [...new Set(items.map((item) => item.workType))];
    const query = new URLSearchParams({
      projectKeys: projectKey,
      issuetypeNames: issueTypes.map(jiraIssueTypeName).join(","),
      expand: "projects.issuetypes.fields",
    });
    try {
      const response = await this.#fetch(
        `${this.baseUrl}/rest/api/3/issue/createmeta?${query}`,
        {
          method: "GET",
          headers: this.#headers(),
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (!response.ok) {
        return {
          valid: false,
          issue: `Jira create-metadata validation failed with HTTP ${response.status}.`,
        };
      }
      const raw = await response.text();
      if (new TextEncoder().encode(raw).length > 2_000_000) {
        return {
          valid: false,
          issue:
            "Jira create-metadata response exceeded the 2 MB safety limit.",
        };
      }
      const metadata = JSON.parse(raw) as CreateMetadataResponse;
      const project = metadata.projects?.find(
        (candidate) => candidate.key === projectKey,
      );
      if (!project) {
        return {
          valid: false,
          issue: "Jira create metadata did not include the configured project.",
        };
      }

      for (const workType of issueTypes) {
        const typeMetadata = project.issuetypes?.find(
          (candidate) =>
            candidate.name &&
            normalizedIssueType(candidate.name) ===
              normalizedIssueType(workType),
        );
        if (!typeMetadata?.fields) {
          return {
            valid: false,
            issue: `Jira create metadata did not include issue type ${workType}.`,
          };
        }
        const typeItems = items.filter((item) => item.workType === workType);
        const sentFields = new Set([
          "project",
          "issuetype",
          "summary",
          "description",
          "priority",
          "labels",
          ...(typeItems.some((item) => item.component) ? ["components"] : []),
          ...(typeItems.some((item) => item.parentExternalId)
            ? ["parent"]
            : []),
        ]);
        const unavailable = [...sentFields].filter(
          (field) =>
            !["project", "issuetype"].includes(field) &&
            !(field in typeMetadata.fields!),
        );
        if (unavailable.length) {
          return {
            valid: false,
            issue: `Jira issue type ${workType} does not expose configured field(s): ${unavailable.join(", ")}.`,
          };
        }
        const unsupportedRequired = Object.entries(typeMetadata.fields)
          .filter(
            ([field, configuration]) =>
              configuration.required &&
              !configuration.hasDefaultValue &&
              !sentFields.has(field),
          )
          .map(([field]) => field);
        if (unsupportedRequired.length) {
          return {
            valid: false,
            issue: `Jira issue type ${workType} requires unsupported configured field(s): ${unsupportedRequired.join(", ")}.`,
          };
        }
      }
      return { valid: true };
    } catch {
      return {
        valid: false,
        issue:
          "Jira create-metadata validation failed without exposing credentials.",
      };
    }
  }

  async publish(
    request: JiraPublicationRequest,
  ): Promise<JiraPublicationResult> {
    const prior = await this.#store.get(request.idempotencyReference);
    if (prior) return { ...prior, replayed: true };
    await this.#audit?.({
      action: "jira.publish",
      outcome: "attempted",
      idempotencyReference: request.idempotencyReference,
      itemCount: request.items.length,
    });
    const issues = validatePublicationGuard(request, this.writeEnabled);
    if (!this.configured) issues.push("Jira credentials are not configured.");
    const project = issues.length
      ? null
      : await this.validateProject(request.projectKey);
    if (project && !project.valid && project.issue) issues.push(project.issue);
    const createMetadata =
      issues.length === 0
        ? await this.validateCreateMetadata(request.projectKey, request.items)
        : null;
    if (createMetadata && !createMetadata.valid && createMetadata.issue) {
      issues.push(createMetadata.issue);
    }
    if (issues.length) {
      const blocked: JiraPublicationResult = {
        status: "Blocked",
        idempotencyReference: request.idempotencyReference,
        replayed: false,
        items: [],
        issues,
      };
      await this.#audit?.({
        action: "jira.publish",
        outcome: "blocked",
        idempotencyReference: request.idempotencyReference,
        itemCount: request.items.length,
      });
      return blocked;
    }

    const ordered = orderJiraParentFirst(request.items);
    const depths = [
      ...new Set(ordered.map((item) => jiraHierarchyDepth(item, ordered))),
    ].sort((a, b) => a - b);
    const jiraKeys = new Map<string, string>();
    const results: JiraPublicationItemResult[] = [];

    for (const depth of depths) {
      const level = ordered.filter(
        (item) => jiraHierarchyDepth(item, ordered) === depth,
      );
      for (const batch of chunks(level, 50)) {
        const eligible: JiraWorkItem[] = [];
        for (const item of batch) {
          if (item.parentExternalId && !jiraKeys.has(item.parentExternalId)) {
            results.push({
              externalId: item.externalId,
              success: false,
              jiraId: null,
              jiraKey: null,
              error: `Parent ${item.parentExternalId} was not created.`,
            });
          } else eligible.push(item);
        }
        if (!eligible.length) continue;
        try {
          const response = await this.#fetch(
            `${this.baseUrl}/rest/api/3/issue/bulk`,
            {
              method: "POST",
              headers: this.#headers(),
              body: JSON.stringify({
                issueUpdates: eligible.map((item) =>
                  toJiraApiPayload(
                    item,
                    request.projectKey,
                    item.parentExternalId
                      ? jiraKeys.get(item.parentExternalId)
                      : undefined,
                  ),
                ),
              }),
              signal: AbortSignal.timeout(30_000),
            },
          );
          if (!response.ok) {
            for (const item of eligible) {
              results.push({
                externalId: item.externalId,
                success: false,
                jiraId: null,
                jiraKey: null,
                error: `Jira bulk create failed with HTTP ${response.status}.`,
              });
            }
            continue;
          }
          const body = (await response.json()) as BulkCreateResponse;
          const failedIndexes = new Map(
            (body.errors ?? []).map((error) => [
              error.failedElementNumber ?? -1,
              Object.values(error.elementErrors ?? {}).join("; ") ||
                `Jira rejected the item with status ${error.status ?? "unknown"}.`,
            ]),
          );
          let createdIndex = 0;
          eligible.forEach((item, index) => {
            const error = failedIndexes.get(index);
            const created = error ? undefined : body.issues?.[createdIndex++];
            if (error || !created?.id || !created.key) {
              results.push({
                externalId: item.externalId,
                success: false,
                jiraId: null,
                jiraKey: null,
                error:
                  error ?? "Jira did not return an ID and key for the item.",
              });
            } else {
              jiraKeys.set(item.externalId, created.key);
              results.push({
                externalId: item.externalId,
                success: true,
                jiraId: created.id,
                jiraKey: created.key,
                error: null,
              });
            }
          });
        } catch {
          for (const item of eligible) {
            results.push({
              externalId: item.externalId,
              success: false,
              jiraId: null,
              jiraKey: null,
              error: "Jira request failed without exposing credentials.",
            });
          }
        }
      }
    }

    const failed = results.filter((result) => !result.success);
    const result: JiraPublicationResult = {
      status: failed.length ? "Partial failure" : "Published",
      idempotencyReference: request.idempotencyReference,
      replayed: false,
      items: results,
      issues: failed.length
        ? [`${failed.length} of ${results.length} work items failed.`]
        : [],
    };
    await this.#store.save(result);
    await this.#audit?.({
      action: "jira.publish",
      outcome: result.status,
      idempotencyReference: request.idempotencyReference,
      itemCount: request.items.length,
    });
    return result;
  }

  #headers(): HeadersInit {
    return {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(`${this.email}:${this.apiToken}`).toString("base64")}`,
    };
  }
}
