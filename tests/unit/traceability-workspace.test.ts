import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SourcesTraceability } from "@/components/SourcesTraceability";
import { QualityActions } from "@/components/QualityActions";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import {
  inspectEvidence,
  inspectableAudit,
  linkedEvidenceItems,
  requirementQualityCriteria,
  sourceGroup,
  traceabilityContext,
} from "@/lib/ux/traceability";
import { projectWorkspace } from "@/lib/ux/workspace";
import { startNewVersion } from "@/lib/workflow/start-new-version";

function citedProject() {
  const project = createDemoProject();
  const source = project.sources.find((entry) => entry.chunks.length)!;
  const chunk = source.chunks[0]!;
  const reference = {
    documentId: source.documentId,
    chunkId: chunk.chunkId,
    shortEvidenceSnippet: chunk.text.slice(0, 100),
    sourceAuthority: source.authority,
    pageNumber: chunk.pageNumber,
    sectionHeading: chunk.sectionHeading,
  };
  project.prd!.requirements[0]!.sourceReferences = [reference];
  project.prd!.sections[0]!.sourceReferences = [reference];
  return { project, source, chunk, reference };
}

describe("version-specific source traceability", () => {
  it("checks document, chunk, literal quote, authority and location against the current context", () => {
    const { project, reference } = citedProject();
    const context = traceabilityContext(project);
    expect(inspectEvidence(context, reference)).toEqual({
      valid: true,
      issues: [],
    });
    expect(
      inspectEvidence(context, { ...reference, documentId: "missing-source" }),
    ).toEqual({ valid: false, issues: ["unknown-document"] });
    expect(
      inspectEvidence(context, { ...reference, chunkId: "missing-passage" }),
    ).toEqual({ valid: false, issues: ["unknown-chunk"] });
    expect(
      inspectEvidence(context, {
        ...reference,
        shortEvidenceSnippet:
          "Unsupported statement not present in the supplied source.",
      }).issues,
    ).toContain("quote-not-present");
    expect(
      inspectEvidence(context, {
        ...reference,
        sourceAuthority: "Unverified",
        pageNumber: 999,
        sectionHeading: "Wrong heading",
      }).issues,
    ).toEqual(["wrong-page", "wrong-authority", "heading-mismatch"]);
  });

  it("does not describe normalized or case-insensitive matches as exact excerpts", () => {
    const { project, reference } = citedProject();
    const changed = reference.shortEvidenceSnippet.toUpperCase();
    expect(changed).not.toBe(reference.shortEvidenceSnippet);
    expect(
      inspectEvidence(traceabilityContext(project), {
        ...reference,
        shortEvidenceSnippet: changed,
      }),
    ).toEqual({ valid: false, issues: ["quote-not-present"] });
  });

  it("keeps excluded sources visible but rejects them as verified evidence", () => {
    const { project, source, reference } = citedProject();
    source.included = false;
    expect(inspectEvidence(traceabilityContext(project), reference)).toEqual({
      valid: false,
      issues: ["excluded-document"],
    });
  });

  it("does not validate rejected extraction or omitted recorded location as exact evidence", () => {
    const { project, source, reference, chunk } = citedProject();
    source.extractionStatus = "Rejected";
    expect(
      inspectEvidence(traceabilityContext(project), reference).issues,
    ).toContain("source-unreadable");
    source.extractionStatus = "Extracted";
    chunk.pageNumber = 8;
    chunk.sectionHeading = "Actual heading";
    expect(
      inspectEvidence(traceabilityContext(project), {
        ...reference,
        pageNumber: null,
        sectionHeading: null,
      }).issues,
    ).toEqual(["wrong-page", "heading-mismatch"]);
  });

  it("never validates a historical snapshot against the current corpus when the source archive is absent", () => {
    const { project, reference } = citedProject();
    const version = project.prdVersions[0]!;
    project.intakeArchives = [];
    const context = traceabilityContext(project, version.versionId);
    expect(context.document).toEqual(version.snapshot);
    expect(context.sources).toEqual([]);
    expect(context.sourceSnapshot).toBe("unavailable");
    expect(inspectEvidence(context, reference)).toEqual({
      valid: false,
      issues: ["snapshot-unavailable"],
    });
  });

  it("uses immutable archived source and contributor inputs when the current source has changed", () => {
    const { project, reference } = citedProject();
    project.prdVersions.at(-1)!.snapshot = structuredClone(project.prd!);
    const versionId = project.prdVersions.at(-1)!.versionId;
    const next = startNewVersion(project, {
      reason: "Review the next version with changed sources.",
      actorDisplayName: "Partner reviewer",
    });
    next.sources
      .find((entry) => entry.documentId === reference.documentId)!
      .chunks.find((entry) => entry.chunkId === reference.chunkId)!.text =
      "Current source has different business content.";
    const before = structuredClone(next);
    const historical = traceabilityContext(next, versionId);
    expect(historical.sourceSnapshot).toBe("archived");
    expect(inspectEvidence(historical, reference).valid).toBe(true);
    expect(inspectEvidence(traceabilityContext(next), reference).valid).toBe(
      false,
    );
    expect(historical.stakeholderInputs).toEqual(
      next.intakeArchives[0]!.stakeholderInputs,
    );
    expect(next).toEqual(before);
  });

  it("rejects archives associated with a different project or generation run", () => {
    const { project } = citedProject();
    const versionId = project.prdVersions.at(-1)!.versionId;
    const next = startNewVersion(project, {
      reason: "Collect new inputs for the next version.",
      actorDisplayName: "Business partner",
    });
    next.intakeArchives[0]!.runId = "different-run";
    expect(traceabilityContext(next, versionId).sourceSnapshot).toBe(
      "unavailable",
    );
    next.intakeArchives[0]!.runId = project.prdVersions.at(-1)!.relatedRunId;
    next.intakeArchives[0]!.projectId = "different-project";
    expect(traceabilityContext(next, versionId).sourceSnapshot).toBe(
      "unavailable",
    );
  });

  it("links one actual passage to its requirements, sections and discovery questions", () => {
    const { project, source, chunk, reference } = citedProject();
    project.clarificationQuestions[0]!.sourceReferences = [reference];
    const links = linkedEvidenceItems(
      traceabilityContext(project),
      source.documentId,
      chunk.chunkId,
    );
    expect(links.requirements.map((entry) => entry.requirementId)).toContain(
      project.prd!.requirements[0]!.requirementId,
    );
    expect(links.sections.map((entry) => entry.sectionId)).toContain(
      project.prd!.sections[0]!.sectionId,
    );
    expect(links.questions.map((entry) => entry.questionId)).toContain(
      project.clarificationQuestions[0]!.questionId,
    );
    expect(
      linkedEvidenceItems(
        traceabilityContext(project),
        source.documentId,
        "not-cited",
      ),
    ).toEqual({ requirements: [], sections: [], questions: [] });
  });

  it("groups existing canonical source types without introducing integration source categories", () => {
    const source = createDemoProject().sources[0]!;
    expect(sourceGroup({ ...source, sourceType: "Policy" })).toBe("reference");
    expect(sourceGroup({ ...source, sourceType: "Workshop note" })).toBe("sme");
    expect(sourceGroup({ ...source, sourceType: "Business input" })).toBe(
      "sme",
    );
    expect(sourceGroup({ ...source, sourceType: "Source code" })).toBe(
      "supporting",
    );
    expect(sourceGroup({ ...source, sourceType: "Other" })).toBe("supporting");
  });

  it("maps functional and non-functional requirements to the existing actual quality criteria", () => {
    const requirement = createDemoProject().prd!.requirements[0]!;
    expect(
      requirementQualityCriteria({ ...requirement, category: "Functional" }),
    ).toContain("acceptance-criteria-coverage");
    expect(
      requirementQualityCriteria({ ...requirement, category: "Security" }),
    ).toContain("nfr-category-coverage");
    expect(
      requirementQualityCriteria({ ...requirement, category: "Security" }),
    ).not.toContain("acceptance-criteria-coverage");
  });
});

describe("inspectable persisted audit", () => {
  it("retains actor, actual time and explicit version without inferring unknown associations", () => {
    const project = createDemoStarterProject();
    project.auditEvents = [
      {
        eventId: "actual-event",
        projectId: project.metadata.projectId,
        runId: project.workflowRuns[0]!.runId,
        previousState: null,
        newState: null,
        timestamp: "2026-10-19T12:30:00.000Z",
        actorType: "Human",
        actorId: "actual-partner",
        reason: "Updated the recorded source.",
        relatedArtifactVersion: null,
        modelCallId: null,
        correlationId: "correlation-partner",
        metadata: { documentId: "source-actual" },
      },
    ];
    const before = structuredClone(project);
    expect(inspectableAudit(project)).toEqual([
      expect.objectContaining({
        id: "actual-event",
        actor: "actual-partner",
        timestamp: "2026-10-19T12:30:00.000Z",
        version: null,
        details: expect.objectContaining({ documentId: "source-actual" }),
      }),
    ]);
    expect(project).toEqual(before);
  });

  it("includes actual feedback and decisions while deduplicating archived answer records", () => {
    const project = createDemoProject();
    const version = project.prdVersions.at(-1)!;
    project.draftFeedback.push({
      feedbackId: "actual-feedback",
      versionId: version.versionId,
      sectionId: project.prd!.sections[0]!.sectionId,
      rating: "Needs improvement",
      comment: "Clarify the scope boundary.",
      actorDisplayName: "Business partner",
      createdAt: "2026-10-19T12:30:00.000Z",
    });
    const next = startNewVersion(project, {
      reason: "Partner review needs a new draft.",
      actorDisplayName: "Business partner",
    });
    const answer = next.intakeArchives[0]!.clarificationAnswers[0]!;
    next.clarificationAnswers.push(structuredClone(answer));
    const records = inspectableAudit(next);
    expect(
      records.find((record) => record.id === "actual-feedback"),
    ).toMatchObject({
      kind: "feedback",
      actor: "Business partner",
      version: version.version,
    });
    expect(
      records.filter((record) => record.id === answer.answerId),
    ).toHaveLength(1);
    expect(
      records.find((record) => record.id === answer.answerId)?.version,
    ).toBe(version.version);
  });

  it("keeps different answer contents distinct rather than attributing a changed answer to the old version", () => {
    const project = createDemoProject();
    const next = startNewVersion(project, {
      reason: "Review another version with partner feedback.",
      actorDisplayName: "Partner",
    });
    const original = next.intakeArchives[0]!.clarificationAnswers[0]!;
    const changed = {
      ...original,
      response:
        "A distinct current answer has not been archived with the old version.",
    };
    next.clarificationAnswers.push(changed);
    const records = inspectableAudit(next).filter(
      (record) => record.id === original.answerId,
    );
    expect(records).toHaveLength(2);
    expect(
      records.find((record) => record.description === changed.response)
        ?.version,
    ).toBeNull();
    expect(
      records.find((record) => record.description === original.response)
        ?.version,
    ).toBe(project.prdVersions.at(-1)!.version);
  });
});

describe("traceability and quality interface copy", () => {
  it("renders English/Spanish controls while preserving source and authored document text", () => {
    const { project, source } = citedProject();
    const english = renderToStaticMarkup(
      createElement(SourcesTraceability, {
        canonicalProject: project,
        language: "en",
      }),
    );
    const spanish = renderToStaticMarkup(
      createElement(SourcesTraceability, {
        canonicalProject: project,
        language: "es",
      }),
    );
    expect(english).toContain("Sources &amp; Traceability");
    expect(spanish).toContain("Fuentes y trazabilidad");
    expect(spanish).toContain("Contexto de evidencia");
    expect(english).toContain(source.filename);
    expect(spanish).toContain(source.filename);
    expect(english).toContain(project.prd!.requirements[0]!.title);
    expect(spanish).toContain(project.prd!.requirements[0]!.title);
    expect(spanish).not.toContain("Padawan");
  });

  it("shows at most three actual recommendations, provisional/formal distinction, and scoring explanations", () => {
    const project = createDemoProject();
    const quality = projectWorkspace(project).quality;
    const output = renderToStaticMarkup(
      createElement(QualityActions, {
        canonicalProject: project,
        language: "es",
        quality,
        onNavigate: () => undefined,
      }),
    );
    expect(
      (output.match(/data-testid="workspace-quality-action"/g) ?? []).length,
    ).toBeLessThanOrEqual(3);
    expect(output).toContain("Indicador de la Guía de Calidad");
    expect(output).toContain("Cómo funcionan el indicador y los bloqueos");
    expect(output).toContain("Cada proporción incluida tiene el mismo peso");
    expect(output).toContain(
      "no demuestran por sí solas que una cita sea válida",
    );
    expect(output).toContain("ninguno sustituye la aprobación humana");
    expect(output).not.toContain("Padawan");
  });

  it("never invents a reviewed score when the validated workspace projection is absent", () => {
    const project = createDemoProject();
    const output = renderToStaticMarkup(
      createElement(QualityActions, {
        canonicalProject: project,
        language: "en",
      }),
    );
    expect(output).toContain("Not yet assessed");
    expect(output).not.toContain("Formal review recorded");
    expect(output).not.toContain('data-testid="workspace-quality-action"');
  });
});
