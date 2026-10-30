import { describe, expect, it } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import {
  createPreparedBrdExample,
  isPreparedBrdExample,
} from "@/lib/workflow/prepared-brd-example";

describe("prepared editable BRD examples", () => {
  it("creates complete unapproved workspaces without changing the original fixture", () => {
    const original = createDemoProject();
    const first = createPreparedBrdExample("en");
    const second = createPreparedBrdExample("es");
    expect(first.metadata.projectId).not.toBe(second.metadata.projectId);
    expect(first.prd!.sections).toHaveLength(22);
    expect(first.prd!.requirements).toHaveLength(9);
    expect(first.prd!.status).toBe("Draft");
    expect(first.approvals).toEqual([]);
    expect(first.modelUsage).toEqual([]);
    expect(first.workflowRuns[0]!.state).toBe("HUMAN_REVIEW");
    expect(first.qualityReport!.sectionScores).toHaveLength(22);
    expect(second.prd!.language).toBe("Spanish");
    expect(
      second.prd!.sections.some(
        (section) => section.title === "Resumen ejecutivo",
      ),
    ).toBe(true);
    expect(second.prd!.requirements[0]!.requirementStatement).toContain("debe");
    expect(
      first.prd!.requirements.map((requirement) => requirement.requirementId),
    ).toEqual(
      original.prd!.requirements.map(
        (requirement) => requirement.requirementId,
      ),
    );
    expect(
      first.sources.map((source) => [
        source.preview,
        source.checksum,
        source.chunks.map((chunk) => chunk.text),
      ]),
    ).toEqual(
      original.sources.map((source) => [
        source.preview,
        source.checksum,
        source.chunks.map((chunk) => chunk.text),
      ]),
    );
    for (const source of first.sources) {
      expect(
        second.sources.some((other) => other.documentId === source.documentId),
      ).toBe(false);
      expect(source.projectId).toBe(first.metadata.projectId);
      for (const chunk of source.chunks)
        expect(chunk.documentId).toBe(source.documentId);
    }
    for (const reference of second.prd!.requirements.flatMap(
      (requirement) => requirement.sourceReferences,
    )) {
      const source = second.sources.find(
        (entry) => entry.documentId === reference.documentId,
      )!;
      const chunk = source.chunks.find(
        (entry) => entry.chunkId === reference.chunkId,
      )!;
      expect(chunk.text).toContain(reference.shortEvidenceSnippet);
    }
    expect(createDemoProject()).toEqual(original);
  });

  it("only recognizes the trusted server-created marker", () => {
    const example = createPreparedBrdExample("en");
    expect(isPreparedBrdExample(example)).toBe(true);
    example.auditEvents = [];
    expect(isPreparedBrdExample(example)).toBe(false);
    expect(isPreparedBrdExample(createDemoProject())).toBe(false);
  });
});
