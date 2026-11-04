import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { structuredOutputFormat } from "@/lib/ai/structured-output-format";
import { syntheticSmokeProject } from "@/scripts/smoke-live-workflow";
import { createDemoProject } from "@/fixtures/demo-project";
import {
  LiveModelCallError,
  MockModelProvider,
  type ModelProvider,
} from "@/lib/ai";
import { suggestClarificationAnswer } from "@/lib/ai/clarification-suggestion";
import {
  buildReadinessEvidenceCatalogue,
  verifiedEvidenceHandleSchema,
} from "@/lib/ai/readiness-semantics";
import { readWorkspaceAsset } from "@/lib/ai/workspace-assets";
import { recordModelFailure } from "@/lib/api/project-service";
import { ClarificationEvidenceSuggestionSchema } from "@/lib/schemas";

function scenario() {
  const project = syntheticSmokeProject();
  const question = {
    ...createDemoProject().clarificationQuestions[0]!,
    projectId: project.metadata.projectId,
    sourceReferences: [],
    stakeholderId: null,
    status: "Open" as const,
  };
  project.clarificationQuestions = [question];
  return { project, question };
}

describe("editable suggestion evidence handles", () => {
  it("expands exact source references without exposing handles, recording answers or granting approval", async () => {
    const { project, question } = scenario();
    const before = structuredClone(project);
    let calls = 0;
    const result = await suggestClarificationAnswer(
      project,
      question,
      new MockModelProvider((request) => {
        calls++;
        expect(request.schemaName).toBe("clarification_answer_suggestion_v3");
        expect(request.promptVersion).toBe("clarification-suggestion-v5");
        expect(request.maxOutputTokens).toBe(1500);
        const input = JSON.parse(request.input);
        return {
          suggestion: `The provided source states: ${input.evidenceCatalogue[0].reference.shortEvidenceSnippet}`,
          basis: "Source-backed",
          rationale:
            "The selected verified passage supports this editable starting point.",
          referenceHandles: [input.evidenceCatalogue[0].handle],
        };
      }),
    );
    expect(calls).toBe(1);
    expect(result.humanReviewRequired).toBe(true);
    expect(result).not.toHaveProperty("referenceHandles");
    expect(result.sourceReferences).toEqual([
      buildReadinessEvidenceCatalogue(project, {
        clarificationQuestions: [question],
      })[0]!.reference,
    ]);
    expect(project.sources).toEqual(before.sources);
    expect(project.clarificationAnswers).toEqual(before.clarificationAnswers);
    expect(project.clarificationQuestions).toEqual(
      before.clarificationQuestions,
    );
    expect(project.approvals).toEqual([]);
    expect(project.prd).toBeNull();
    expect(project.workflowRuns).toEqual(before.workflowRuns);
    expect(project.promptVersions.at(-1)?.checksum).toBe(
      createHash("sha256")
        .update(
          await readWorkspaceAsset("prompts/clarification-suggestion-v5.md"),
        )
        .digest("hex"),
    );
  });

  it.each([
    "unknown-handle",
    "repeated-handle",
    "raw-citation",
    "model-approval",
    "source-backed-empty",
  ])("rejects unsafe evidence or authority: %s", async (failure) => {
    const { project, question } = scenario();
    let calls = 0;
    try {
      await suggestClarificationAnswer(
        project,
        question,
        new MockModelProvider((request) => {
          calls++;
          const input = JSON.parse(request.input);
          const result = {
            suggestion:
              "This draft answer still needs an accountable human decision.",
            basis: "Source-backed",
            rationale:
              "The source is a proposed basis for the editable answer.",
            referenceHandles: [input.evidenceCatalogue[0].handle],
          };
          if (failure === "unknown-handle")
            result.referenceHandles = ["evidence-invented"];
          if (failure === "repeated-handle")
            result.referenceHandles.push(result.referenceHandles[0]);
          if (failure === "source-backed-empty") result.referenceHandles = [];
          if (failure === "raw-citation")
            return {
              ...result,
              sourceReferences: [
                { shortEvidenceSnippet: "Fabricated policy quote" },
              ],
            };
          if (failure === "model-approval")
            return { ...result, humanReviewRequired: false, approved: true };
          return result;
        }),
      );
      throw new Error("Unsafe suggestion was accepted");
    } catch (error) {
      expect(error).toBeInstanceOf(LiveModelCallError);
      expect(error).toMatchObject({
        providerCode: "MALFORMED_OUTPUT",
        usage: { outcome: "Failure" },
      });
      recordModelFailure(
        project,
        error as LiveModelCallError,
        "corr-suggestion-rejected",
      );
    }
    expect(calls).toBe(1);
    expect(project.modelUsage).toHaveLength(1);
    expect(project.modelUsage[0]?.promptVersion).toBe(
      "clarification-suggestion-v5",
    );
    expect(project.clarificationQuestions[0]?.status).toBe("Open");
    expect(project.clarificationAnswers).toEqual([]);
    expect(project.approvals).toEqual([]);
    expect(JSON.stringify(project.auditEvents)).not.toContain(
      "Fabricated policy quote",
    );
  });

  it("permits an explicitly labelled assumption while preserving unconditional human review", async () => {
    const { project, question } = scenario();
    const result = await suggestClarificationAnswer(
      project,
      question,
      new MockModelProvider(() => ({
        suggestion:
          "Proposed assumption: ask the accountable owner to confirm the remaining scope.",
        basis: "Proposed assumption",
        rationale:
          "The owner must supply the missing decision before adopting this proposal.",
        referenceHandles: [],
      })),
    );
    expect(result).toMatchObject({
      basis: "Proposed assumption",
      sourceReferences: [],
      humanReviewRequired: true,
    });
    expect(project.clarificationAnswers).toEqual([]);
    expect(project.approvals).toEqual([]);
  });

  it("retains usage and prompt provenance when an adapter returns malformed schema-successful output", async () => {
    const { project, question } = scenario();
    const underlying = new MockModelProvider(() => ({
      suggestion: "A reviewed human input remains necessary for this proposal.",
      basis: "Proposed assumption",
      rationale: "The source does not settle the human decision.",
      referenceHandles: [],
    }));
    const provider: ModelProvider = {
      name: "malformed adapter",
      async generate(request) {
        const result = await underlying.generate(request);
        return result.ok
          ? { ...result, data: { unsafe: true } as never }
          : result;
      },
    };
    try {
      await suggestClarificationAnswer(project, question, provider);
      throw new Error("Malformed output was accepted");
    } catch (error) {
      expect(error).toBeInstanceOf(LiveModelCallError);
      recordModelFailure(
        project,
        error as LiveModelCallError,
        "corr-malformed-suggestion",
      );
    }
    expect(project.modelUsage[0]?.outcome).toBe("Failure");
    expect(project.promptVersions.at(-1)?.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(project.clarificationAnswers).toEqual([]);
  });

  it.each([999, 1001])(
    "keeps enum limits and classifies excess scope of %s choices before a provider call",
    async (choiceCount) => {
      const { project, question } = scenario();
      const catalogue = buildReadinessEvidenceCatalogue(project, {
        clarificationQuestions: [question],
      });
      const maximum = Array.from({ length: 998 }, (_, index) => ({
        ...catalogue[0]!,
        handle: `evidence-${String(index + 1).padStart(4, "0")}`,
      }));
      const schema = structuredOutputFormat(
        ClarificationEvidenceSuggestionSchema.extend({
          referenceHandles: verifiedEvidenceHandleSchema(maximum, 998),
        }),
        "clarification_answer_suggestion_v3",
      ).schema;
      let enumCount = 0;
      const walk = (value: unknown) => {
        if (!value || typeof value !== "object") return;
        const object = value as Record<string, unknown>;
        if (Array.isArray(object.enum)) enumCount += object.enum.length;
        Object.values(object).forEach(walk);
      };
      walk(schema);
      expect(enumCount).toBe(1000);
      const source = project.sources[0]!;
      source.chunks = Array.from({ length: choiceCount }, (_, index) => ({
        ...source.chunks[0]!,
        chunkId: `scope-chunk-${index}`,
        ordinal: index,
      }));
      let calls = 0;
      await expect(
        suggestClarificationAnswer(
          project,
          question,
          new MockModelProvider(() => {
            calls++;
            return {};
          }),
        ),
      ).rejects.toMatchObject({ code: "MODEL_INPUT_TOO_LARGE" });
      expect(calls).toBe(0);
      expect(project.clarificationAnswers).toEqual([]);
    },
  );
});
