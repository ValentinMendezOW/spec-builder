import { describe, expect, it, vi } from "vitest";
import { zodTextFormat } from "openai/helpers/zod";
import { createDemoProject } from "@/fixtures/demo-project";
import {
  authoredEvidenceSchema,
  authoredFixtureWire,
  buildAuthoredEvidenceCatalogue,
  expandAuthoredEvidence,
} from "@/lib/ai/authored-evidence";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";
import { MockModelProvider, runLiveModelAction } from "@/lib/ai";

function fixture() {
  const project = createDemoProject();
  const document = project.prd!;
  const catalogue = buildAuthoredEvidenceCatalogue(project);
  const wire = authoredFixtureWire(document, catalogue);
  return { project, document, catalogue, wire };
}

describe("source-bound authored evidence", () => {
  it("expands selected IDs to exact citations without changing the source or wire data", () => {
    const { project, catalogue, wire } = fixture();
    const before = structuredClone({ project, catalogue, wire });
    const expanded = expandAuthoredEvidence(project, wire, catalogue);
    expect(expanded.approval).toBeNull();
    expect(expanded.requirements[0]!.sourceReferences.length).toBeGreaterThan(
      0,
    );
    expect(
      expanded.requirements
        .filter((requirement) => !requirement.sourceReferences.length)
        .every(
          (requirement) =>
            requirement.inference &&
            requirement.status === "Unresolved" &&
            requirement.confidenceLabel === "Low",
        ),
    ).toBe(true);
    const references = expanded.requirements.flatMap(
      (requirement) => requirement.sourceReferences,
    );
    expect(
      references.every((reference) =>
        isExactReadinessReference(project, reference),
      ),
    ).toBe(true);
    expect({ project, catalogue, wire }).toEqual(before);
    expect([...expanded.sourceAppendix].sort()).toEqual(
      [
        ...new Set(
          catalogue.choices
            .filter((choice) =>
              wire.evidenceBindings.some((row) =>
                row.referenceHandles.includes(choice.handle),
              ),
            )
            .map((choice) => choice.reference.documentId),
        ),
      ].sort(),
    );
  });

  it("rejects unknown handles, repeated selections and invented citation fields", () => {
    const { project, catalogue, wire } = fixture();
    const unknown = structuredClone(wire);
    unknown.evidenceBindings[0]!.referenceHandles = ["ev-invented"];
    expect(() => expandAuthoredEvidence(project, unknown, catalogue)).toThrow();
    const repeated = structuredClone(wire);
    repeated.evidenceBindings[0]!.referenceHandles = [
      catalogue.choices[0]!.handle,
      catalogue.choices[0]!.handle,
    ];
    expect(() => expandAuthoredEvidence(project, repeated, catalogue)).toThrow(
      "unique",
    );
    expect(
      authoredEvidenceSchema(catalogue).safeParse({ ...wire, approval: {} })
        .success,
    ).toBe(false);
    expect(
      authoredEvidenceSchema(catalogue).safeParse({
        ...wire,
        requirements: [
          { ...wire.requirements[0], sourceReferences: [{}] },
          ...wire.requirements.slice(1),
        ],
      }).success,
    ).toBe(false);
  });

  it("exposes a requirement without selected evidence as unresolved even if the model calls it confident", () => {
    const { project, catalogue, wire } = fixture();
    wire.evidenceBindings.find(
      (row) => row.artifactKind === "requirements" && row.artifactIndex === 0,
    )!.referenceHandles = [];
    wire.requirements[0]!.inference = false;
    wire.requirements[0]!.status = "Confirmed";
    wire.requirements[0]!.confidenceLabel = "High";
    const expanded = expandAuthoredEvidence(project, wire, catalogue);
    expect(expanded.requirements[0]).toMatchObject({
      sourceReferences: [],
      inference: true,
      status: "Unresolved",
      confidenceLabel: "Low",
      reviewStatus: "Needs review",
    });
  });

  it("rejects missing, duplicate, out-of-range binding rows and duplicate artifact IDs", () => {
    const { project, catalogue, wire } = fixture();
    expect(() =>
      expandAuthoredEvidence(
        project,
        { ...wire, evidenceBindings: wire.evidenceBindings.slice(1) },
        catalogue,
      ),
    ).toThrow("Every authored artifact");
    expect(() =>
      expandAuthoredEvidence(
        project,
        {
          ...wire,
          evidenceBindings: [
            ...wire.evidenceBindings,
            wire.evidenceBindings[0]!,
          ],
        },
        catalogue,
      ),
    ).toThrow("unique");
    expect(() =>
      expandAuthoredEvidence(
        project,
        {
          ...wire,
          evidenceBindings: [
            ...wire.evidenceBindings,
            {
              artifactKind: "sections",
              artifactIndex: 999,
              referenceHandles: [],
            },
          ],
        },
        catalogue,
      ),
    ).toThrow("unique");
    const duplicateId = structuredClone(wire);
    duplicateId.requirements[1]!.requirementId =
      duplicateId.requirements[0]!.requirementId;
    expect(() =>
      expandAuthoredEvidence(project, duplicateId, catalogue),
    ).toThrow("IDs");
  });

  it("rejects changed, excluded, foreign and tampered evidence catalogues", () => {
    const { project, catalogue, wire } = fixture();
    const changed = structuredClone(project);
    changed.sources[0]!.chunks[0]!.text += " Changed authoritative policy.";
    expect(() => expandAuthoredEvidence(changed, wire, catalogue)).toThrow(
      "snapshot",
    );
    const excluded = structuredClone(project);
    excluded.sources[0]!.included = false;
    expect(() => expandAuthoredEvidence(excluded, wire, catalogue)).toThrow(
      "snapshot",
    );
    expect(() =>
      expandAuthoredEvidence(project, wire, {
        ...catalogue,
        projectId: "foreign-project",
      }),
    ).toThrow("snapshot");
    const tampered = structuredClone(catalogue);
    tampered.choices[0]!.reference.shortEvidenceSnippet = "invented passage";
    expect(() => expandAuthoredEvidence(project, wire, tampered)).toThrow(
      "snapshot",
    );
  });

  it("retains the end of long chunks and fails excess scope without truncating choices", () => {
    const { project } = fixture();
    project.prd = null;
    const source = project.sources[0]!;
    source.chunks[0]!.text =
      "a".repeat(500) + " Verified policy at the end of a long source chunk.";
    const catalogue = buildAuthoredEvidenceCatalogue(project);
    expect(
      catalogue.choices.some((choice) =>
        choice.reference.shortEvidenceSnippet.includes("policy at the end"),
      ),
    ).toBe(true);
    source.chunks = Array.from({ length: 1_001 }, (_, index) => ({
      ...source.chunks[0]!,
      chunkId: `large-chunk-${index}`,
      ordinal: index,
      text: `Selected literal passage number ${index}.`,
    }));
    expect(() => buildAuthoredEvidenceCatalogue(project)).toThrow(
      expect.objectContaining({ code: "MODEL_INPUT_TOO_LARGE" }),
    );
  });

  it("accounts for all enums in the actual provider schema, with one evidence enum", () => {
    const { catalogue } = fixture();
    const schema = zodTextFormat(
      authoredEvidenceSchema(catalogue),
      "synthetic_document",
    ).schema;
    const handleEnums: unknown[][] = [];
    function visit(value: unknown): void {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object")
        Object.entries(value).forEach(([key, entry]) => {
          if (
            key === "enum" &&
            Array.isArray(entry) &&
            entry.includes(catalogue.choices[0]!.handle)
          )
            handleEnums.push(entry);
          else visit(entry);
        });
    }
    visit(schema);
    expect(handleEnums).toHaveLength(1);
    expect(handleEnums[0]).toHaveLength(catalogue.choices.length);
    const oversized = {
      ...catalogue,
      choices: Array.from({ length: 999 }, (_, index) => ({
        ...catalogue.choices[0]!,
        handle: `ev-large-${index}`,
      })),
    };
    expect(() => authoredEvidenceSchema(oversized)).toThrow(
      expect.objectContaining({ code: "MODEL_INPUT_TOO_LARGE" }),
    );
  });

  it("deduplicates canonical citations regardless of property order at the catalogue boundary", () => {
    const { project } = fixture();
    project.sources = [project.sources[0]!];
    const source = project.sources[0]!;
    source.chunks = Array.from({ length: 1_000 }, (_, index) => ({
      ...source.chunks[0]!, chunkId: `boundary-chunk-${index}`, ordinal: index,
      text: `Exact authoritative source passage ${index}.`,
    }));
    for (const kind of ["sections", "objectives", "userJourneys", "requirements", "dependencies", "decisions"] as const)
      for (const artifact of project.prd![kind]) artifact.sourceReferences = [];
    const chunk = source.chunks[0]!;
    project.prd!.requirements[0]!.sourceReferences = [{
      sourceAuthority: source.authority,
      shortEvidenceSnippet: chunk.text,
      sectionHeading: chunk.sectionHeading,
      pageNumber: chunk.pageNumber,
      chunkId: chunk.chunkId,
      documentId: source.documentId,
    }];
    const catalogue = buildAuthoredEvidenceCatalogue(project);
    expect(catalogue.choices).toHaveLength(1_000);
    expect(new Set(catalogue.choices.map((choice) => choice.handle)).size).toBe(1_000);
  });

  it("rejects an oversized source scope before a model call or prompt mutation", async () => {
    const { project } = fixture();
    project.prd = null;
    project.readiness = null;
    project.clarificationQuestions = [];
    project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
    project.sources[0]!.chunks = Array.from({ length: 1_001 }, (_, index) => ({
      ...project.sources[0]!.chunks[0]!,
      chunkId: `large-chunk-${index}`,
      ordinal: index,
      text: `Literal passage ${index}.`,
    }));
    const before = structuredClone(project);
    const provider = new MockModelProvider();
    const generate = vi.spyOn(provider, "generate");
    await expect(
      runLiveModelAction(project, "generate-prd", provider),
    ).rejects.toMatchObject({ code: "MODEL_INPUT_TOO_LARGE" });
    expect(generate).not.toHaveBeenCalled();
    expect(project).toEqual(before);
  });
});
