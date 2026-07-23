import { describe, expect, it, vi } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import {
  buildJiraDryRun,
  convertPrdToJira,
  createJiraCsvExport,
  JiraCloudAdapter,
  jiraHierarchyDepth,
  JiraHierarchyError,
  MockJiraAdapter,
  orderJiraParentFirst,
  textToAdf,
  validateJiraCsv,
  validateJiraHierarchy,
} from "@/lib/jira";
import {
  escapeCsvCell,
  parseCsvRows,
  prdToDocx,
  prdToHtml,
  prdToMarkdown,
  prdToTechnicalRequirementsAnnexMarkdown,
} from "@/lib/exports";
import type { Approval, JiraWorkItem } from "@/lib/schemas";

describe("Jira conversion and exports", () => {
  it("orders parents first without changing sibling order", () => {
    const items = createDemoProject().jiraWorkItems;
    const ordered = orderJiraParentFirst([
      items[1]!,
      items[4]!,
      items[0]!,
      ...items.slice(2, 4),
      ...items.slice(5),
    ]);
    for (const [index, item] of ordered.entries()) {
      if (item.parentExternalId) {
        expect(
          ordered.findIndex(
            (candidate) => candidate.externalId === item.parentExternalId,
          ),
        ).toBeLessThan(index);
      }
    }
  });

  it("rejects duplicate, missing, and type-invalid hierarchy relationships", () => {
    const items = createDemoProject().jiraWorkItems;
    expect(() =>
      orderJiraParentFirst([
        items[0]!,
        { ...items[1]!, parentExternalId: "MISSING-EPIC" },
      ]),
    ).toThrow(JiraHierarchyError);
    expect(
      validateJiraHierarchy([items[0]!, { ...items[0]! }]).join(" "),
    ).toMatch(/Duplicate/);
    expect(
      validateJiraHierarchy([
        items[0]!,
        {
          ...items[1]!,
          workType: "Subtask",
          parentExternalId: items[0]!.externalId,
        },
      ]).join(" "),
    ).toMatch(/Story or Task parent/);
    expect(jiraHierarchyDepth(items[1]!, items)).toBe(1);
  });

  it("escapes quotes, commas, and multiline values in a valid UTF-8 CSV", () => {
    expect(escapeCsvCell('A, "quoted"\nvalue')).toBe('"A, ""quoted""\nvalue"');
    const project = createDemoProject();
    project.jiraWorkItems[1]!.description =
      'Line one, with comma\nLine two says "yes"';
    project.jiraWorkItems[1]!.labels.push("token=sk-secretvalue123");
    const result = createJiraCsvExport(project.jiraWorkItems, {
      exportedAt: "2026-01-15T16:00:00.000Z",
    });
    expect(result.csv.startsWith("\uFEFF")).toBe(true);
    expect(validateJiraCsv(result.csv)).toEqual([]);
    const rows = parseCsvRows(result.csv);
    expect(rows[0]).toContain("Summary");
    expect(rows[2]).toContain(project.jiraWorkItems[1]!.description);
    expect(result.csv).not.toContain("secretvalue123");
    expect(result.manifest.rowCount).toBe(project.jiraWorkItems.length);
    expect(() =>
      createJiraCsvExport(project.jiraWorkItems, {
        exportedAt: "not-a-timestamp",
      }),
    ).toThrow(/timestamp/);
    expect(validateJiraCsv("Work item ID,Summary,Parent\r\nA,,B\r\n")).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/empty Summary/),
        expect.stringMatching(/before it appears/),
      ]),
    );
  });

  it("creates ADF paragraphs and bullet lists", () => {
    const adf = textToAdf("Paragraph\n- first\n- second\n\nEnd");
    expect(adf).toEqual(expect.objectContaining({ version: 1, type: "doc" }));
    expect(adf.content.some((node) => node.type === "bulletList")).toBe(true);
  });

  it("only converts a human-approved PRD and preserves AI review labels", () => {
    const project = createDemoProject();
    const prd = project.prd;
    if (!prd) throw new Error("Fixture PRD missing");
    expect(() => convertPrdToJira(prd)).toThrow(/human-approved/);
    const approval: Approval = {
      approvalId: "approval-test",
      projectId: project.metadata.projectId,
      artifactType: "PRD",
      artifactId: prd.documentId,
      status: "Approved",
      actorType: "Human",
      actorId: "product-owner",
      actorDisplayName: "Product Owner",
      persona: "Product Owner",
      rationale: "Approved for test",
      approvedAt: "2026-01-15T16:00:00.000Z",
    };
    prd.status = "Approved";
    prd.approval = approval;
    const items = convertPrdToJira(prd);
    expect(items.some((item) => item.workType === "Epic")).toBe(true);
    expect(items.filter((item) => item.workType === "Story")).toHaveLength(
      prd.requirements.length,
    );
    expect(
      items.every(
        (item) =>
          item.labels.includes("ai-generated") &&
          item.humanApprovalStatus === "Not approved",
      ),
    ).toBe(true);
  });

  it("offers dry-run payloads even when writes and credentials are unavailable", () => {
    const project = createDemoProject();
    const result = buildJiraDryRun(project.jiraWorkItems, "DEMO", false, false);
    expect(result.valid).toBe(true);
    expect(result.payloads).toHaveLength(project.jiraWorkItems.length);
    expect(result.issues.join(" ")).toMatch(/credentials|disabled/);
    expect(buildJiraDryRun([], "DEMO", false, false).valid).toBe(false);
  });

  it("guards publication and makes approved mock writes idempotent", async () => {
    const project = createDemoProject();
    const adapter = new MockJiraAdapter(true);
    const blocked = await adapter.publish({
      projectKey: "DEMO",
      items: project.jiraWorkItems,
      prdApproved: false,
      approval: null,
      secondConfirmation: false,
      idempotencyReference: "publication-test",
    });
    expect(blocked.status).toBe("Blocked");

    const approval: Approval = {
      approvalId: "jira-approval-test",
      projectId: project.metadata.projectId,
      artifactType: "Jira publication",
      artifactId: "jira-publication-test",
      status: "Approved",
      actorType: "Human",
      actorId: "product-owner",
      actorDisplayName: "Product Owner",
      persona: "Product Owner",
      rationale: "Confirmed exact payload",
      approvedAt: "2026-01-15T16:00:00.000Z",
    };
    const approvedItems: JiraWorkItem[] = project.jiraWorkItems.map((item) => ({
      ...item,
      humanApprovalStatus: "Approved",
    }));
    const request = {
      projectKey: "DEMO",
      items: approvedItems,
      prdApproved: true,
      approval,
      secondConfirmation: true,
      idempotencyReference: "publication-approved-test",
    } as const;
    const first = await adapter.publish(request);
    const replay = await adapter.publish(request);
    expect(first.status).toBe("Published");
    expect(replay.replayed).toBe(true);
    expect(replay.items).toEqual(first.items);
  });

  it("publishes Jira Cloud parents before children in bounded, idempotent batches", async () => {
    const project = createDemoProject();
    const items = [project.jiraWorkItems[0]!, project.jiraWorkItems[1]!].map(
      (item) => ({
        ...item,
        humanApprovalStatus: "Approved" as const,
      }),
    );
    const approval: Approval = {
      approvalId: "jira-cloud-approval",
      projectId: project.metadata.projectId,
      artifactType: "Jira publication",
      artifactId: "jira-cloud-publication",
      status: "Approved",
      actorType: "Human",
      actorId: "product-owner",
      actorDisplayName: "Product Owner",
      persona: "Product Owner",
      rationale: "Confirmed the displayed payload",
      approvedAt: "2026-01-15T16:00:00.000Z",
    };
    const batches: Array<{
      issueUpdates: Array<{ fields: { parent?: { key: string } } }>;
    }> = [];
    let nextIssue = 1;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === "GET" && url.includes("/issue/createmeta?")) {
          const fields = {
            summary: { required: true },
            description: { required: false },
            priority: { required: false },
            labels: { required: false },
            components: { required: false },
            parent: { required: false },
          };
          return new Response(
            JSON.stringify({
              projects: [
                {
                  key: "DEMO",
                  issuetypes: [
                    { name: "Epic", fields },
                    { name: "Story", fields },
                  ],
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (init?.method === "GET") return new Response("{}", { status: 200 });
        const body = JSON.parse(String(init?.body)) as (typeof batches)[number];
        batches.push(body);
        return new Response(
          JSON.stringify({
            issues: body.issueUpdates.map(() => {
              const sequence = nextIssue++;
              return { id: String(sequence), key: `DEMO-${sequence}` };
            }),
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      },
    );
    const audit = vi.fn();
    const adapter = new JiraCloudAdapter({
      baseUrl: "https://fictional.atlassian.net",
      email: "fictional@example.test",
      apiToken: "synthetic-token",
      writeEnabled: true,
      fetch: fetchMock,
      audit,
    });
    const request = {
      projectKey: "DEMO",
      items,
      prdApproved: true,
      approval,
      secondConfirmation: true,
      idempotencyReference: "cloud-publication-test",
    } as const;
    const result = await adapter.publish(request);
    expect(result.status).toBe("Published");
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/issue/createmeta?"),
      ),
    ).toBe(true);
    expect(batches).toHaveLength(2);
    expect(batches.every((batch) => batch.issueUpdates.length <= 50)).toBe(
      true,
    );
    expect(batches[0]?.issueUpdates[0]?.fields.parent).toBeUndefined();
    expect(batches[1]?.issueUpdates[0]?.fields.parent?.key).toBe("DEMO-1");
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "Published" }),
    );

    const callsAfterFirstPublish = fetchMock.mock.calls.length;
    const replay = await adapter.publish(request);
    expect(replay.replayed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(callsAfterFirstPublish);
  });

  it("refuses to send Jira credentials to a non-HTTPS base URL", async () => {
    const fetchMock = vi.fn();
    const adapter = new JiraCloudAdapter({
      baseUrl: "http://fictional.atlassian.test",
      email: "fictional@example.test",
      apiToken: "synthetic-token",
      writeEnabled: true,
      fetch: fetchMock,
    });
    expect(adapter.configured).toBe(false);
    await expect(adapter.validateProject("DEMO")).resolves.toEqual({
      valid: false,
      issue: "Jira Cloud base URL must be a valid HTTPS URL.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks Jira publication when configured create fields cannot be validated", async () => {
    const project = createDemoProject();
    const item = {
      ...project.jiraWorkItems[0]!,
      humanApprovalStatus: "Approved" as const,
    };
    const approval: Approval = {
      approvalId: "jira-metadata-approval",
      projectId: project.metadata.projectId,
      artifactType: "Jira publication",
      artifactId: "jira-metadata-publication",
      status: "Approved",
      actorType: "Human",
      actorId: "administrator",
      actorDisplayName: "Administrator",
      persona: "Administrator",
      rationale: "Confirmed exact payload",
      approvedAt: "2026-01-15T16:00:00.000Z",
    };
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        void init;
        if (String(input).includes("/issue/createmeta?")) {
          return new Response(
            JSON.stringify({
              projects: [
                {
                  key: "DEMO",
                  issuetypes: [
                    {
                      name: "Epic",
                      fields: {
                        summary: { required: true },
                        description: { required: false },
                        labels: { required: false },
                        components: { required: false },
                      },
                    },
                  ],
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response("{}", { status: 200 });
      },
    );
    const adapter = new JiraCloudAdapter({
      baseUrl: "https://fictional.atlassian.net",
      email: "fictional@example.test",
      apiToken: "synthetic-token",
      writeEnabled: true,
      fetch: fetchMock,
    });
    const result = await adapter.publish({
      projectKey: "DEMO",
      items: [item],
      prdApproved: true,
      approval,
      secondConfirmation: true,
      idempotencyReference: "metadata-block-test",
    });
    expect(result.status).toBe("Blocked");
    expect(result.issues.join(" ")).toMatch(/priority/);
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(false);
  });

  it("records mixed Jira bulk outcomes against the correct temporary IDs", async () => {
    const project = createDemoProject();
    const items = [project.jiraWorkItems[0]!, project.jiraWorkItems[4]!].map(
      (item) => ({ ...item, humanApprovalStatus: "Approved" as const }),
    );
    const approval: Approval = {
      approvalId: "jira-partial-approval",
      projectId: project.metadata.projectId,
      artifactType: "Jira publication",
      artifactId: "jira-partial-publication",
      status: "Approved",
      actorType: "Human",
      actorId: "administrator",
      actorDisplayName: "Administrator",
      persona: "Administrator",
      rationale: "Confirmed exact payload",
      approvedAt: "2026-01-15T16:00:00.000Z",
    };
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/issue/createmeta?")) {
          return new Response(
            JSON.stringify({
              projects: [
                {
                  key: "DEMO",
                  issuetypes: [
                    {
                      name: "Epic",
                      fields: {
                        summary: {},
                        description: {},
                        priority: {},
                        labels: {},
                        components: {},
                      },
                    },
                  ],
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (init?.method === "POST") {
          return new Response(
            JSON.stringify({
              issues: [{ id: "2", key: "DEMO-2" }],
              errors: [
                {
                  failedElementNumber: 0,
                  status: 400,
                  elementErrors: { summary: "Rejected first item" },
                },
              ],
            }),
            { status: 201 },
          );
        }
        return new Response("{}", { status: 200 });
      },
    );
    const result = await new JiraCloudAdapter({
      baseUrl: "https://fictional.atlassian.net",
      email: "fictional@example.test",
      apiToken: "synthetic-token",
      writeEnabled: true,
      fetch: fetchMock,
    }).publish({
      projectKey: "DEMO",
      items,
      prdApproved: true,
      approval,
      secondConfirmation: true,
      idempotencyReference: "partial-publication-test",
    });
    expect(result.status).toBe("Partial failure");
    expect(result.items).toEqual([
      expect.objectContaining({
        externalId: items[0]!.externalId,
        success: false,
      }),
      expect.objectContaining({
        externalId: items[1]!.externalId,
        success: true,
        jiraKey: "DEMO-2",
      }),
    ]);
  });

  it("renders safe PRD Markdown, HTML, and a real DOCX archive", async () => {
    const prd = createDemoProject().prd;
    if (!prd) throw new Error("Fixture PRD missing");
    const markdown = prdToMarkdown(prd);
    const html = prdToHtml(prd);
    const docx = await prdToDocx(prd);
    expect(markdown).toContain("DRAFT: human review required");
    expect(markdown).toContain("REQ-FUN-001");
    expect(html).toContain("<!doctype html>");
    expect(html).not.toContain("<script>");
    expect([...docx.slice(0, 2)]).toEqual([0x50, 0x4b]);
  });

  it("derives a technical requirements annex from the canonical BRD", () => {
    const prd = createDemoProject().prd;
    if (!prd) throw new Error("Fixture PRD missing");
    const integration = prd.requirements.find(
      (requirement) => requirement.category === "Integration",
    );
    const reference = integration?.sourceReferences[0];
    if (!integration || !reference)
      throw new Error("Fixture integration evidence missing");

    const annex = prdToTechnicalRequirementsAnnexMarkdown(prd);

    expect(annex).toContain("Technical requirements annex");
    expect(annex).toContain("deterministic view of canonical BRD version");
    expect(annex).toContain(integration.requirementId);
    expect(annex).toContain(integration.acceptanceCriteria[0]!.statement);
    expect(annex).toContain(`[${reference.documentId}/${reference.chunkId}`);
    expect(annex).toContain("oq-performance");
    expect(annex).toContain("Append-only event history");
    expect(annex).not.toContain("REQ-FUN-001:");
  });
});
