import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  runSyntheticWorkflowSmoke,
  syntheticSmokeProject,
  syntheticQuestionAnswer,
  SYNTHETIC_POLICY_VERSION,
} from "@/scripts/smoke-live-workflow";
import { CanonicalProjectSchema } from "@/lib/schemas";
import { MockModelProvider } from "@/lib/ai";
import { createDemoProject } from "@/fixtures/demo-project";

describe("isolated deployment smoke harness", () => {
  it("keeps handcrafted role answers complete, source-grounded and within the canonical input limit", () => {
    const project = syntheticSmokeProject();
    const sourceText = project.sources
      .flatMap((source) => source.chunks.map((chunk) => chunk.text))
      .join("\n");
    expect(SYNTHETIC_POLICY_VERSION).toBe("2.0.0");
    expect(project.sources[0]?.filename).toBe("synthetic-smoke-policy-v2.md");
    const responses = new Set<string>();
    for (const stakeholder of project.stakeholderInputs) {
      for (const purpose of [
        "Source gap",
        "Problem challenge",
        "Scope",
        "Stakeholder input",
        "Contradiction",
      ] as const) {
        const response = syntheticQuestionAnswer({
          targetRole: stakeholder.targetRole,
          purpose,
        });
        expect(response.length).toBeLessThanOrEqual(4_000);
        // All factual paragraphs after the purpose-specific introduction are exact authored source passages.
        expect(
          response
            .split("\n")
            .slice(1)
            .every((paragraph) => sourceText.includes(paragraph)),
        ).toBe(true);
      }
      responses.add(stakeholder.response);
    }
    expect(responses.size).toBe(4);
    expect(project.approvals).toEqual([]);
  });

  it("leaves newly raised consistency questions authoritative rather than auto-answering them to reach authoring", async () => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), "spec-smoke-consultation-"),
    );
    const readiness = structuredClone(createDemoProject().readiness!);
    readiness.criticalBlockers = [];
    readiness.contradictions = [];
    const baseQuestion = {
      ...readiness.clarificationQuestions[0]!,
      stakeholderId: null,
      sourceReferences: [],
      status: "Open" as const,
    };
    const provider = new MockModelProvider((request) => {
      if (request.schemaName === "clarification_answer_suggestion_v3")
        return {
          suggestion:
            "The supplied synthetic policy describes the owner's retry identity and scope.",
          basis: "Proposed assumption",
          rationale:
            "The accountable contributor must explicitly review the draft answer.",
          referenceHandles: [],
        };
      return {
        ...readiness,
        projectId: request.projectId,
        clarificationQuestions: [
          {
            ...baseQuestion,
            projectId: request.projectId,
            questionId:
              request.schemaName === "intake_consistency_evidence_v3"
                ? "cq-new-unresolved-conflict"
                : "cq-initial-owner-input",
            priority: "Critical",
            purpose:
              request.schemaName === "intake_consistency_evidence_v3"
                ? "Contradiction"
                : "Scope",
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
        status: "needs_clarification",
        calls: 3,
        approvals: 0,
        exportAllowed: false,
        databaseWrites: 0,
        externalWrites: 0,
      });
      expect(
        summary.metrics.some((metric) => metric.workflowStep === "authoring"),
      ).toBe(false);
      const project = CanonicalProjectSchema.parse(
        JSON.parse(
          await readFile(
            path.join(root, summary.runId, "canonical-output.json"),
            "utf8",
          ),
        ),
      );
      expect(project.workflowRuns.at(-1)?.state).toBe("BLOCKED");
      expect(
        project.intakeBlockers.some(
          (blocker) =>
            blocker.origin === "Consistency" && blocker.status === "Open",
        ),
      ).toBe(true);
      expect(
        project.clarificationQuestions.some(
          (question) =>
            question.purpose === "Contradiction" &&
            question.priority === "Critical" &&
            question.status === "Open",
        ),
      ).toBe(true);
      expect(project.prd).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("blocks nonliteral readiness and an unknown correction handle before later steps or artifacts", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "spec-smoke-rejected-"));
    const provider = new MockModelProvider((request) => {
      const input = JSON.parse(request.input);
      if (request.schemaName === "readiness_evidence_repair_v2")
        return {
          corrections: input.questions.map(
            (_question: unknown, questionIndex: number) => ({
              questionIndex,
              referenceHandles: ["evidence-fabricated"],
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
