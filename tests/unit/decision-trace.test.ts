import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { AuditEventSchema, CanonicalProjectSchema } from "@/lib/schemas";
import {
  decisionSnapshot,
  decisionSnapshotReference,
  projectDecisionEventId,
  recordProjectDecision,
  type ProjectDecisionInput,
} from "@/lib/workflow/decision-trace";
import { calculateQualityReport } from "@/lib/validation";
import { projectWorkspace } from "@/lib/ux/workspace";

const input: ProjectDecisionInput = {
  kind: "scope-change",
  summary: "Recorded the mobile scope.",
  rationale: "The product sponsor confirmed the launch boundary.",
  correlationId: "request-scope-1",
  actor: {
    actorType: "Human",
    actorId: "person-123",
    actorDisplayName: "Ana López",
    actorRole: "Product Owner",
    identityKind: "local-declared",
  },
  items: [{ kind: "project", id: "scope" }],
};

describe("canonical decision trace", () => {
  it("retains legacy audit records without inventing an author name or role", () => {
    const project = createDemoStarterProject();
    const legacy = project.auditEvents[0]!;
    expect(AuditEventSchema.parse(legacy)).toEqual(legacy);
    expect(legacy.actorDisplayName).toBeUndefined();
    expect(legacy.actorRole).toBeUndefined();
    expect(CanonicalProjectSchema.parse(project)).toEqual(project);
  });

  it("records a server-stamped named decision with exact snapshots and no source text in metadata", () => {
    const before = createDemoStarterProject();
    const original = structuredClone(before);
    const next = structuredClone(before);
    next.metadata.name = "Mobile application";
    const source = before.sources[0]!;
    const result = recordProjectDecision(before, next, {
      ...input,
      evidence: [
        { documentId: source.documentId, chunkId: source.chunks[0]!.chunkId },
      ],
    });
    const event = result.auditEvents.at(-1)!;
    expect(event).toMatchObject({
      ...input.actor,
      projectId: before.metadata.projectId,
      correlationId: input.correlationId,
    });
    expect(Date.parse(event.timestamp)).toBeGreaterThan(
      Date.parse(before.metadata.updatedAt),
    );
    expect(event.decision).toMatchObject({
      kind: "scope-change",
      stage: "discovery",
      summary: input.summary,
      rationale: input.rationale,
    });
    expect(event.decision!.beforeSnapshot).toEqual(
      decisionSnapshotReference(before),
    );
    expect(event.decision!.afterSnapshot).toEqual(
      decisionSnapshotReference(result),
    );
    expect(event.decision!.evidence[0]!.sourceChecksum).toBe(source.checksum);
    expect(event.metadata).toEqual({ decisionKind: "scope-change" });
    expect(decisionSnapshot(result).auditEvents).toEqual([]);
    expect(before).toEqual(original);
    expect(result.approvals).toEqual(before.approvals);
  });

  it("uses stable request identities, preserves prior decisions and records supersession", () => {
    const before = createDemoStarterProject();
    const first = recordProjectDecision(before, before, input);
    const retried = recordProjectDecision(first, first, input);
    expect(retried).toEqual(first);
    expect(first.auditEvents.at(-1)!.eventId).toBe(
      projectDecisionEventId(
        before.metadata.projectId,
        input.correlationId,
        input.kind,
      ),
    );
    const second = recordProjectDecision(first, first, {
      ...input,
      correlationId: "request-scope-2",
      rationale: "The sponsor added the assisted channel.",
    });
    expect(second.auditEvents.at(-1)!.decision!.supersedesEventId).toBe(
      first.auditEvents.at(-1)!.eventId,
    );
    expect(second.auditEvents.slice(0, -1)).toEqual(first.auditEvents);
  });

  it("keeps unknown identity explicitly unknown and does not infer a name from the role", () => {
    const before = createDemoStarterProject();
    const next = recordProjectDecision(before, before, {
      ...input,
      actor: { actorType: "Human", actorId: null, actorRole: "App Owner" },
    });
    expect(next.auditEvents.at(-1)).toMatchObject({
      actorId: "unrecorded",
      actorDisplayName: null,
      actorRole: "App Owner",
      identityKind: "unknown",
    });
  });

  it("retains the original model proposal separately and supersedes a deferral when a human answers", () => {
    const before = createDemoStarterProject();
    const items = [{ kind: "question" as const, id: "cq-retention" }];
    const proposedContent = [
      {
        questionId: "cq-retention",
        text: "Conservar la ventana revisada en las fuentes.",
        basis: "Proposed assumption",
      },
    ];
    const proposal = recordProjectDecision(before, before, {
      ...input,
      kind: "proposal",
      actor: { actorType: "Model", actorId: "fixture", identityKind: "model" },
      items,
      proposedContent,
    });
    expect(proposal.auditEvents.at(-1)!.decision!.proposedContent).toEqual(
      proposedContent,
    );
    expect(proposal.auditEvents.at(-1)!.metadata).not.toHaveProperty(
      "proposedContent",
    );
    const deferred = recordProjectDecision(proposal, proposal, {
      ...input,
      kind: "clarification-defer",
      correlationId: "defer-1",
      items,
    });
    const accepted = recordProjectDecision(deferred, deferred, {
      ...input,
      kind: "proposal-acceptance",
      correlationId: "accept-1",
      items,
      proposalEventId: proposal.auditEvents.at(-1)!.eventId,
    });
    expect(accepted.auditEvents.at(-1)!.decision).toMatchObject({
      proposalEventId: proposal.auditEvents.at(-1)!.eventId,
      supersedesEventId: deferred.auditEvents.at(-1)!.eventId,
    });
  });

  it("rejects forged source versions, cross-project snapshots, unknown decisions and model approval", () => {
    const before = createDemoStarterProject();
    expect(() =>
      recordProjectDecision(before, before, {
        ...input,
        evidence: [{ documentId: "missing-source" }],
      }),
    ).toThrow(/recorded source/);
    expect(() =>
      recordProjectDecision(before, before, {
        ...input,
        evidence: [
          {
            documentId: before.sources[0]!.documentId,
            sourceChecksum: "wrong",
          },
        ],
      }),
    ).toThrow(/checksum/);
    expect(() =>
      recordProjectDecision(before, before, {
        ...input,
        supersedesEventId: "missing-decision",
      }),
    ).toThrow(/already exist/);
    const another = structuredClone(before);
    another.metadata.projectId = "another-project";
    expect(() => recordProjectDecision(before, another, input)).toThrow(
      /same project/,
    );
    expect(() =>
      recordProjectDecision(before, before, {
        ...input,
        kind: "approval",
        actor: { actorType: "Model", actorId: "model" },
      }),
    ).toThrow(/Only a human/);
  });

  it("only decorates newly recorded human events and transitions", () => {
    const before = createDemoStarterProject();
    const next = structuredClone(before);
    const newHuman = {
      ...next.auditEvents[0]!,
      eventId: "new-human",
      actorId: "Product Owner",
    };
    const newModel = {
      ...newHuman,
      eventId: "new-model",
      actorType: "Model" as const,
      actorId: "generator",
    };
    next.auditEvents.push(newHuman, newModel);
    next.workflowRuns[0]!.transitions.push({
      ...next.workflowRuns[0]!.transitions[0]!,
      transitionId: "new-transition",
    });
    const result = recordProjectDecision(before, next, input);
    expect(
      result.auditEvents.find((event) => event.eventId === "new-human"),
    ).toMatchObject(input.actor);
    expect(
      result.auditEvents.find((event) => event.eventId === "new-model")!
        .actorId,
    ).toBe("generator");
    expect(
      result.auditEvents.find((event) => event.eventId === "new-model"),
    ).toMatchObject({ actorDisplayName: null, identityKind: "model" });
    expect(result.auditEvents[0]).toEqual(before.auditEvents[0]);
    expect(result.workflowRuns[0]!.transitions.at(-1)).toMatchObject(
      input.actor,
    );
  });

  it("does not treat recording a decision as another quality review or workflow completion", () => {
    const before = createDemoProject();
    before.workflowRuns.at(-1)!.state = "FINAL_VALIDATION";
    before.qualityReport = calculateQualityReport(before);
    before.auditEvents.push({
      ...before.auditEvents[0]!,
      eventId: "prior-real-review",
      previousState: "DETERMINISTIC_VALIDATION",
      newState: "MODEL_REVIEW",
      relatedArtifactVersion: before.prd!.version,
      timestamp: "2026-02-01T00:00:00.000Z",
    });
    expect(projectWorkspace(before).quality.status).toBe("reviewed");
    const edited = structuredClone(before);
    edited.prd!.version = "0.2";
    edited.prd!.requirements[0]!.requirementStatement +=
      " Clarified during human editing.";
    edited.prdVersions.push({
      ...edited.prdVersions[0]!,
      versionId: "edited-version",
      version: "0.2",
      timestamp: "2026-02-02T00:00:00.000Z",
      snapshot: structuredClone(edited.prd!),
    });
    edited.qualityReport = calculateQualityReport(edited);
    const recorded = recordProjectDecision(before, edited, {
      ...input,
      kind: "requirement-edit",
    });
    expect(recorded.auditEvents.at(-1)).toMatchObject({
      previousState: null,
      newState: null,
    });
    expect(projectWorkspace(recorded).quality.status).toBe("provisional");
    expect(projectWorkspace(recorded).approvalReady).toBe(false);
  });

  it("does not label repeated workflow operations as replaced decisions", () => {
    const before = createDemoStarterProject();
    const first = recordProjectDecision(before, before, {
      ...input,
      kind: "workflow-operation",
    });
    const second = recordProjectDecision(first, first, {
      ...input,
      kind: "workflow-operation",
      correlationId: "operation-2",
    });
    expect(second.auditEvents.at(-1)!.decision!.supersedesEventId).toBeNull();
  });

  it("timestamps new decisions from the server clock even if imported dates are in the future", () => {
    const before = createDemoStarterProject();
    before.metadata.updatedAt = "2099-01-01T00:00:00.000Z";
    before.auditEvents[0]!.timestamp = before.metadata.updatedAt;
    const start = Date.now();
    const recorded = recordProjectDecision(before, before, input);
    const timestamp = Date.parse(recorded.auditEvents.at(-1)!.timestamp);
    expect(timestamp).toBeGreaterThanOrEqual(start);
    expect(timestamp).toBeLessThanOrEqual(Date.now());
    expect(recorded.auditEvents[0]!.timestamp).toBe("2099-01-01T00:00:00.000Z");
  });
});
