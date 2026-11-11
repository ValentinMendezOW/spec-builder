import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VersionHistory } from "@/components/VersionHistory";
import { DecisionsTimeline } from "@/components/DecisionsTimeline";
import { createDemoProject } from "@/fixtures/demo-project";
import { AuditEventSchema, type AuditEvent } from "@/lib/schemas";
import {
  currentDecisionTarget,
  decisionAuthorKey,
  decisionAuthorLabel,
  decisionIdentityLabel,
  decisionSnapshotFields,
  decisionTimelineEvents,
  emptyDecisionFilters,
  filterDecisionHistory,
  recordedActorName,
  recordedVersionActor,
  supersedingDecision,
} from "@/lib/ux/decision-history";

function event(overrides: Partial<AuditEvent> = {}): AuditEvent {
  return AuditEventSchema.parse({
    eventId: "event-1",
    projectId: "project-1",
    runId: "run-1",
    previousState: "READINESS_ANALYZED",
    newState: "CLARIFICATION_REQUIRED",
    timestamp: "2026-11-10T12:00:00.000Z",
    actorType: "Human",
    actorId: "person-1",
    actorDisplayName: "Ana Rivera",
    actorRole: "App Owner",
    identityKind: "local-declared",
    reason: "Recorded the reviewed scope boundary.",
    relatedArtifactVersion: "0.1",
    modelCallId: null,
    correlationId: "correlation-1",
    metadata: {},
    decision: {
      kind: "clarification-answer",
      summary: "Recorded the scope boundary.",
      rationale: "The pilot excludes branches.",
      stage: "discovery",
      documentVersion: "0.1",
      items: [{ kind: "question", id: "question-1" }],
      evidence: [],
      beforeSnapshot: { snapshotId: "before-1", sha256: "a".repeat(64) },
      afterSnapshot: { snapshotId: "after-1", sha256: "b".repeat(64) },
      supersedesEventId: null,
      proposalEventId: null,
    },
    ...overrides,
  });
}

describe("decision history projection", () => {
  it("never promotes a legacy identifier or selected role to a person's name", () => {
    const legacy = event({
      actorId: "App Owner",
      actorDisplayName: undefined,
      actorRole: undefined,
      identityKind: undefined,
      decision: undefined,
    });
    expect(recordedActorName(legacy)).toBeNull();
    expect(decisionAuthorLabel(legacy, "es")).toBe("No registrado");
    expect(decisionIdentityLabel(legacy, "en")).toBe(
      "Identity verification not recorded",
    );
    expect(
      recordedActorName(
        event({
          actorDisplayName: undefined,
          metadata: { actorDisplayName: "Original saved name" },
        }),
      ),
    ).toBe("Original saved name");
    expect(decisionAuthorLabel(event(), "es")).toBe("Ana Rivera / App Owner");
    expect(decisionAuthorLabel(event(), "en")).toBe("Ana Rivera / App Owner");
    expect(decisionIdentityLabel(event(), "es")).toBe(
      "Identidad local declarada",
    );
  });

  it("filters by recorded author, stage, type, inclusive UTC dates and version without deriving missing values", () => {
    const first = event();
    const last = event({
      eventId: "event-2",
      timestamp: "2026-11-11T23:59:59.999Z",
      decision: {
        ...first.decision!,
        stage: "quality",
        kind: "finding-decision",
        documentVersion: "0.2",
      },
    });
    const legacy = event({
      eventId: "legacy",
      decision: undefined,
      relatedArtifactVersion: null,
      actorDisplayName: undefined,
    });
    const events = [first, last, legacy];
    const copy = structuredClone(events);
    expect(
      filterDecisionHistory(events, {
        ...emptyDecisionFilters,
        author: decisionAuthorKey(last),
        stage: "quality",
        kind: "finding-decision",
        from: "2026-11-11",
        to: "2026-11-11",
        version: "0.2",
      }).map((entry) => entry.eventId),
    ).toEqual(["event-2"]);
    expect(
      filterDecisionHistory(events, {
        ...emptyDecisionFilters,
        kind: "legacy",
      }).map((entry) => entry.eventId),
    ).toEqual(["legacy"]);
    expect(
      filterDecisionHistory(events, {
        ...emptyDecisionFilters,
        version: "0.1",
      }).map((entry) => entry.eventId),
    ).toEqual(["event-1"]);
    expect(
      filterDecisionHistory(events, {
        ...emptyDecisionFilters,
        from: "2026-11-12",
      }),
    ).toEqual([]);
    expect(events).toEqual(copy);
  });

  it("consolidates only companion events in the same run and correlation without dropping proposals or unrelated legacy records", () => {
    const decision = event();
    const companion = event({ eventId: "transition", decision: undefined });
    const otherRun = event({
      eventId: "other-run",
      runId: "other-run",
      decision: undefined,
    });
    const otherCorrelation = event({
      eventId: "other-request",
      correlationId: "other-request",
      decision: undefined,
    });
    const proposal = event({
      eventId: "proposal",
      actorType: "Model",
      decision: { ...decision.decision!, kind: "proposal" },
    });
    const events = [decision, companion, otherRun, otherCorrelation, proposal];
    const before = structuredClone(events);
    expect(
      decisionTimelineEvents(events).map((entry) => entry.eventId),
    ).toEqual(["event-1", "other-run", "other-request", "proposal"]);
    expect(events).toEqual(before);
  });

  it("does not attribute a version to a later feedback author who references that version", () => {
    const version = createDemoProject().prdVersions[0]!;
    const feedback = event({
      timestamp: version.timestamp,
      relatedArtifactVersion: version.version,
      decision: {
        ...event().decision!,
        kind: "feedback",
        items: [{ kind: "version", id: version.versionId }],
      },
    });
    expect(recordedVersionActor([feedback], version)).toBeNull();
  });

  it("retains superseded decisions and joins only explicitly recorded replacement links", () => {
    const original = event();
    const replacement = event({
      eventId: "event-2",
      decision: { ...original.decision!, supersedesEventId: original.eventId },
    });
    expect(
      supersedingDecision([original, replacement], original.eventId)?.eventId,
    ).toBe("event-2");
    expect(
      supersedingDecision([original, replacement], replacement.eventId),
    ).toBeUndefined();
    expect(
      filterDecisionHistory([original, replacement], emptyDecisionFilters),
    ).toHaveLength(2);
  });

  it("links only existing affected items and routes a blocker to its real question", () => {
    const project = createDemoProject();
    const requirement = project.prd!.requirements[0]!;
    expect(
      currentDecisionTarget(project, {
        kind: "requirement",
        id: requirement.requirementId,
      }),
    ).toEqual({ kind: "requirement", id: requirement.requirementId });
    expect(
      currentDecisionTarget(project, { kind: "requirement", id: "removed" }),
    ).toBeNull();
    expect(
      currentDecisionTarget(project, {
        kind: "version",
        id: project.prdVersions[0]!.versionId,
      }),
    ).toBeNull();
    expect(
      currentDecisionTarget(project, {
        kind: "source",
        id: project.sources[0]!.documentId,
      }),
    ).toEqual({ kind: "source", id: project.sources[0]!.documentId });
  });

  it("shows exact document approval and version feedback without linking archived documents to current content", () => {
    const project = createDemoProject();
    const document = project.prd!;
    document.approval = {
      approvalId: "approval-1",
      projectId: project.metadata.projectId,
      artifactType: "PRD",
      artifactId: document.documentId,
      status: "Approved",
      actorType: "Human",
      actorId: "person-ana",
      actorDisplayName: "Ana Rivera",
      persona: "App Owner",
      rationale: "Aprobé esta versión exacta.",
      approvedAt: "2026-11-10T12:00:00.000Z",
    };
    document.status = "Approved";
    expect(
      currentDecisionTarget(project, {
        kind: "document",
        id: document.documentId,
      }),
    ).toEqual({ kind: "section" });
    expect(
      currentDecisionTarget(project, {
        kind: "document",
        id: "archived-document",
      }),
    ).toBeNull();
    const fields = decisionSnapshotFields(
      project,
      [{ kind: "document", id: document.documentId }],
      "es",
    );
    expect(fields).toContainEqual({
      label: "Nombre de quien aprobó",
      value: "Ana Rivera",
    });
    expect(fields).toContainEqual({
      label: "Rol registrado de aprobación",
      value: "App Owner",
    });
    expect(fields).toContainEqual({
      label: "Motivo de aprobación",
      value: "Aprobé esta versión exacta.",
    });
    expect(fields).toContainEqual({ label: "Estado", value: "Aprobado" });
    const version = project.prdVersions[0]!;
    project.draftFeedback.push({
      feedbackId: "feedback-1",
      versionId: version.versionId,
      sectionId: document.sections[0]!.sectionId,
      rating: "Helpful",
      comment: "Keep this exact feedback.",
      actorDisplayName: "Ana Rivera",
      createdAt: "2026-11-10T12:00:00.000Z",
    });
    expect(
      decisionSnapshotFields(
        project,
        [{ kind: "version", id: version.versionId }],
        "en",
      ),
    ).toContainEqual({
      label: "Feedback / feedback-1",
      value: "Keep this exact feedback.",
    });
    expect(
      currentDecisionTarget(project, { kind: "feedback", id: "feedback-1" }),
    ).toEqual({ kind: "section", id: document.sections[0]!.sectionId });
  });

  it("reads affected canonical fields from each snapshot while keeping raw source bodies out of the summary", () => {
    const project = createDemoProject();
    const source = project.sources[0]!;
    const sourceFields = decisionSnapshotFields(
      project,
      [{ kind: "source", id: source.documentId }],
      "es",
    );
    expect(sourceFields).toContainEqual({
      label: source.documentId,
      value: source.filename,
    });
    expect(JSON.stringify(sourceFields)).not.toContain(source.chunks[0]!.text);
    const requirement = project.prd!.requirements[0]!;
    expect(
      decisionSnapshotFields(
        project,
        [{ kind: "requirement", id: requirement.requirementId }],
        "es",
      )[0]!.value,
    ).toBe(requirement.requirementStatement);
    expect(
      decisionSnapshotFields(
        project,
        [{ kind: "requirement", id: "removed" }],
        "es",
      ),
    ).toEqual([{ label: "removed", value: "No registrado" }]);
  });
});

describe("decision timeline interface", () => {
  it("renders localized controls, explicit identity and separate proposal/replacement context", () => {
    const project = createDemoProject();
    const proposal = event({
      eventId: "proposal",
      actorType: "Model",
      actorDisplayName: "Configured model",
      actorRole: undefined,
      identityKind: "model",
      decision: {
        ...event().decision!,
        kind: "proposal",
        proposedContent: [
          {
            questionId: "question-1",
            text: "Keep the original proposal wording.",
            basis: "Proposed assumption",
          },
        ],
      },
    });
    const replacement = event({
      decision: {
        ...event().decision!,
        proposalEventId: "proposal",
        supersedesEventId: "previous",
      },
    });
    project.auditEvents = [
      proposal,
      event({ eventId: "previous" }),
      replacement,
    ];
    const render = (language: "en" | "es") =>
      renderToStaticMarkup(
        createElement(DecisionsTimeline, { project, language }),
      );
    const es = render("es");
    expect(es).toContain("Decisiones");
    expect(es).toContain("Todos los autores");
    expect(es).toContain("Todas las etapas");
    expect(es).toContain("Identidad local declarada");
    expect(es).toContain("Propuesta; no es una decisión humana");
    expect(es).toContain("Ver propuesta original");
    expect(es).toContain("Keep the original proposal wording.");
    expect(es).toContain("Propuesto por IA; requiere revisión humana");
    expect(es).toContain("Ver decisión sustituida");
    expect(es).toContain("Consultar antes y después");
    expect(es).not.toContain("All authors");
    expect(es).not.toContain("·");
    const en = render("en");
    expect(en).toContain("All authors");
    expect(en).toContain("View original proposal");
    expect(en).not.toContain("Todos los autores");
  });
});

it("retains raw historical attribution separately from a verified author name", () => {
  const project = createDemoProject();
  project.prdVersions[0]!.actor = "Historical provider or role label";
  const output = renderToStaticMarkup(
    createElement(VersionHistory, {
      versions: [project.prdVersions[0]!],
      feedback: [],
    }),
  );
  expect(output).toContain("Original recorded attribution");
  expect(output).toContain("Historical provider or role label");
  expect(output).toContain("this is not a verified author identity");
  expect(output).toContain("Not recorded");
});
