import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runSyntheticWorkflowSmoke } from "@/scripts/smoke-live-workflow";
import { CanonicalProjectSchema } from "@/lib/schemas";
import { MockModelProvider } from "@/lib/ai";
import { createDemoProject } from "@/fixtures/demo-project";

describe("isolated deployment smoke harness", () => {
  it("blocks two schema-valid responses with nonliteral evidence before later steps or artifacts", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "spec-smoke-rejected-"));
    const provider = new MockModelProvider((request) => {
      const input = JSON.parse(request.input);
      if (request.schemaName === "readiness_semantic_repair")
        return {
          corrections: input.rejectedReadiness.clarificationQuestions.map(
            (
              question: {
                questionId: string;
                stakeholderId: null;
                sourceReferences: unknown[];
              },
              questionIndex: number,
            ) => ({
              questionIndex,
              questionId: question.questionId,
              stakeholderId: null,
              sourceReferences: question.sourceReferences,
            }),
          ),
        };
      const source = input.sourceCatalogue[0];
      const chunk = source.chunks[0];
      const readiness = createDemoProject().readiness!;
      return {
        ...readiness,
        projectId: request.projectId,
        clarificationQuestions: [
          {
            ...readiness.clarificationQuestions[0]!,
            projectId: request.projectId,
            stakeholderId: null,
            sourceReferences: [
              {
                documentId: source.documentId,
                chunkId: chunk.chunkId,
                pageNumber: chunk.pageNumber,
                sectionHeading: chunk.sectionHeading,
                sourceAuthority: source.authority,
                shortEvidenceSnippet:
                  "The paraphrased quotation is not literal source evidence.",
              },
            ],
          },
        ],
      };
    });
    try {
      const summary = await runSyntheticWorkflowSmoke({
        offline: true,
        archiveRoot: root,
        provider,
      });
      expect(summary).toMatchObject({
        status: "failed",
        errorCode: "MALFORMED_OUTPUT",
        calls: 2,
        approvals: 0,
        exportAllowed: false,
        databaseWrites: 0,
        externalWrites: 0,
      });
      // Schema-successful responses are recorded as rejected at the application boundary.
      expect(summary.metrics).toHaveLength(2);
      expect(
        summary.metrics.every((metric) => metric.outcome === "Failure"),
      ).toBe(true);
      const directory = path.join(root, summary.runId);
      expect(await readdir(directory)).toContain("2-request.json");
      expect(await readdir(directory)).not.toContain("3-request.json");
      const responsePath = path.join(directory, "1-response.json");
      expect((await stat(responsePath)).mode & 0o077).toBe(0);
      const project = CanonicalProjectSchema.parse(
        JSON.parse(
          await readFile(path.join(directory, "canonical-output.json"), "utf8"),
        ),
      );
      expect(project.workflowRuns.at(-1)?.state).toBe("SOURCES_INGESTED");
      expect(project.readiness).toBeNull();
      expect(project.prd).toBeNull();
      expect(project.prdVersions).toEqual([]);
      expect(project.approvals).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("runs all five real workflow boundaries offline with private archives, bounded calls and no approval", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "spec-smoke-"));
    try {
      const summary = await runSyntheticWorkflowSmoke({
        offline: true,
        archiveRoot: root,
      });
      expect(summary).toMatchObject({
        status: "completed",
        mode: "offline",
        calls: 5,
        maximumCalls: 6,
        approvals: 0,
        exportAllowed: false,
        databaseWrites: 0,
        externalWrites: 0,
      });
      expect(summary.metrics.map((metric) => metric.workflowStep)).toEqual([
        "readiness",
        "readiness",
        "readiness",
        "authoring",
        "review",
      ]);
      const directory = path.join(root, summary.runId);
      const files = await readdir(directory);
      expect(files.filter((file) => /-request.json$/.test(file))).toHaveLength(
        5,
      );
      const request = JSON.parse(
        await readFile(path.join(directory, "1-request.json"), "utf8"),
      );
      expect(request.hashes.prompt).toMatch(/^[a-f0-9]{64}$/);
      expect(request.hashes.outputSchema).toMatch(/^[a-f0-9]{64}$/);
      expect(
        (await stat(path.join(directory, "1-request.json"))).mode & 0o077,
      ).toBe(0);
      const project = CanonicalProjectSchema.parse(
        JSON.parse(
          await readFile(path.join(directory, "canonical-output.json"), "utf8"),
        ),
      );
      expect(project.metadata.projectId).toMatch(/^synthetic-smoke-/);
      expect(project.prd?.approval).toBeNull();
      expect(project.approvals).toEqual([]);
      expect(project.prd?.requirements).toHaveLength(10);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
