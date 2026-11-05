import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import { curatedDemoClarification } from "@/fixtures/demo-clarification-answers";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { suggestClarificationAnswer } from "@/lib/ai/clarification-suggestion";
import { suggestClarificationBatch } from "@/lib/ai/clarification-batch";
import { applyClarificationBatch } from "@/lib/workflow/clarification-batch";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";

const scenario = () =>
  runDemoAction(createDemoStarterProject(), "analyze-readiness");
afterEach(() => vi.unstubAllEnvs());

describe("curated demo clarification examples", () => {
  it.each(["English", "Spanish"] as const)(
    "covers every starter question in %s with unchanged exact evidence and a visible example label",
    async (language) => {
      const project = scenario();
      const original = structuredClone(project);
      const answers = await Promise.all(
        project.clarificationQuestions.map((question) =>
          suggestClarificationAnswer(project, question, undefined, language),
        ),
      );
      expect(answers).toHaveLength(10);
      expect(
        new Set(answers.map((answer) => answer.suggestion)).size,
      ).toBeGreaterThan(5);
      for (const answer of answers) {
        expect(answer.suggestion).toContain(
          language === "Spanish" ? "Ejemplo de demo" : "Demo example",
        );
        expect(answer).toMatchObject({
          basis: "Proposed assumption",
          humanReviewRequired: true,
          usage: null,
          totalTokens: 0,
        });
        expect(answer.sourceReferences.length).toBeGreaterThan(0);
        expect(
          answer.sourceReferences.every((reference) =>
            isExactReadinessReference(project, reference),
          ),
        ).toBe(true);
      }
      const retention = answers[0]!;
      expect(retention.suggestion).toContain("verified_at");
      expect(retention.suggestion).toContain("30");
      expect(retention.suggestion).toContain("24");
      expect(
        retention.sourceReferences.map((reference) => reference.documentId),
      ).toEqual(["src-alta-architecture-controls", "src-alta-product-brief"]);
      expect(project).toEqual(original);
    },
  );

  it("rejects renamed or altered sources instead of attaching fabricated citations to the shortcut", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    const project = scenario();
    const question = project.clarificationQuestions.find(
      (entry) => entry.questionId === "cq-core-problem",
    )!;
    project.sources[0]!.chunks[0]!.text +=
      " This source now differs from the frozen example.";
    expect(curatedDemoClarification(project, question, "English")).toBeNull();
    const ordinary = await suggestClarificationAnswer(project, question);
    expect(ordinary.sourceReferences).toEqual([]);
    expect(ordinary.suggestion).toContain("No verifiable curated answer");
    await expect(
      suggestClarificationBatch(project, {
        questionIds: [question.questionId],
        demoFixture: true,
      }),
    ).rejects.toThrow("do not match the curated demo example");
  });

  it("cites actual isolated IDs and rejects ambiguous or renamed matching passages", () => {
    const project = scenario();
    for (const source of project.sources) {
      source.documentId = `isolated-${source.documentId}`;
      for (const chunk of source.chunks) {
        chunk.documentId = source.documentId;
        chunk.chunkId = `isolated-${chunk.chunkId}`;
      }
    }
    const question = project.clarificationQuestions.find(
      (entry) => entry.questionId === "cq-core-problem",
    )!;
    const suggestion = curatedDemoClarification(project, question, "English")!;
    expect(suggestion).not.toBeNull();
    expect(
      suggestion.sourceReferences.every(
        (reference) =>
          reference.documentId.startsWith("isolated-") &&
          reference.chunkId.startsWith("isolated-") &&
          isExactReadinessReference(project, reference),
      ),
    ).toBe(true);
    const duplicate = structuredClone(project.sources[0]!);
    duplicate.documentId = "another-copy";
    project.sources.push(duplicate);
    expect(curatedDemoClarification(project, question, "English")).toBeNull();
    project.sources.pop();
    project.sources[0]!.filename = "unrelated-source.docx";
    expect(curatedDemoClarification(project, question, "English")).toBeNull();
  });

  it.each(["false", "", undefined])(
    "rejects shortcut mode %s even for a saved demo project",
    async (mode) => {
      vi.stubEnv("DEMO_MODE", mode);
      const project = scenario();
      const original = structuredClone(project);
      await expect(
        suggestClarificationBatch(project, {
          questionIds: ["cq-retention"],
          demoFixture: true,
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(project).toEqual(original);
    },
  );

  it("records reviewed ordinary answers, keeps the conflict open, and accepts its separate human answer without granting approval", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    const project = scenario();
    const preview = await suggestClarificationBatch(project, {
      questionIds: project.clarificationQuestions.map(
        (question) => question.questionId,
      ),
      demoFixture: true,
    });
    const conflict = preview.suggestions.find(
      (row) => row.requiresSpecificResolution,
    )!;
    expect(conflict.questionId).toBe("cq-source-conflict-1");
    const input = {
      inputFingerprint: preview.inputFingerprint,
      demoFixture: true,
      answers: preview.suggestions
        .filter((row) => !row.requiresSpecificResolution)
        .map((row) => ({
          questionId: row.questionId,
          response: row.suggestion,
          disposition: "Continue with assumption" as const,
          confirmed: true as const,
        })),
    };
    expect(() =>
      applyClarificationBatch(project, {
        ...input,
        answers: [
          {
            questionId: conflict.questionId,
            response: conflict.suggestion,
            disposition: "Answered",
            confirmed: true,
          },
        ],
      }),
    ).toThrow("specific resolution");
    const recorded = applyClarificationBatch(
      project,
      input,
      "demo-test-correlation",
    );
    expect(recorded.auditEvents.at(-1)).toMatchObject({
      correlationId: "demo-test-correlation",
      actorType: "Human",
      metadata: { demoFixture: true, answerCount: 9 },
    });
    expect(recorded.workflowRuns.at(-1)!.state).toBe("CLARIFICATION_REQUIRED");
    expect(() => runDemoAction(recorded, "generate-prd")).toThrow();
    const resolved = runDemoAction(recorded, "answer-clarification", {
      questionId: conflict.questionId,
      response: conflict.suggestion,
      disposition: "Answered",
    });
    expect(resolved.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
    const checked = await checkIntakeConsistency(resolved);
    expect(checked.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
    expect(checked.prd).toBeNull();
    expect(checked.approvals).toEqual([]);
    expect(() => runDemoAction(checked, "export")).toThrow();
  });
});
