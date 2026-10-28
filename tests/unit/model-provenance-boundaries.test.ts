import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { createSpanishDemoBrd } from "@/fixtures/demo-brd-spanish";
import {
  readWorkspaceAsset,
  loadWorkspacePrompt,
} from "@/lib/ai/workspace-assets";
import {
  LiveModelCallError,
  MockModelProvider,
  runLiveModelAction,
  type ModelProvider,
} from "@/lib/ai";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import { startNewVersion } from "@/lib/workflow/start-new-version";
import { runDemoAction } from "@/lib/workflow";
import { recordModelFailure } from "@/lib/api/project-service";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
function readyProject() {
  const project = createDemoStarterProject();
  project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
  return project;
}

describe("model provenance and consistency trust boundaries", () => {
  it("reads only configured assets and registers the exact prompt bytes for legacy projects", async () => {
    await expect(readWorkspaceAsset("../../.env")).rejects.toMatchObject({
      code: "CONFIGURATION_ERROR",
    });
    await expect(
      readWorkspaceAsset("prompts/not-configured.md"),
    ).rejects.toMatchObject({ code: "CONFIGURATION_ERROR" });
    const project = createDemoProject();
    project.promptVersions = [];
    const prompt = await loadWorkspacePrompt(
      project,
      "prompts/readiness-v4.md",
      "readiness",
    );
    expect(prompt.record.checksum).toBe(sha(prompt.content));
    expect(project.promptVersions).toEqual([prompt.record]);
    project.promptVersions[0]!.checksum = "0".repeat(64);
    await expect(
      loadWorkspacePrompt(project, "prompts/readiness-v4.md", "readiness"),
    ).rejects.toMatchObject({ code: "CONFIGURATION_ERROR" });
  });

  it("never reuses demo consistency to authorize live drafting", async () => {
    const demo = await checkIntakeConsistency(readyProject());
    const live = structuredClone(demo);
    live.metadata.demoMode = false;
    let calls = 0;
    const readiness = createDemoProject().readiness!;
    const provider = new MockModelProvider(() => {
      calls++;
      return {
        ...readiness,
        contradictions: [
          "The live source and stakeholder disagree about document retention.",
        ],
        criticalBlockers: [],
        clarificationQuestions: [],
      };
    });
    const reviewed = await checkIntakeConsistency(live, provider);
    expect(calls).toBe(1);
    expect(reviewed.intakeConsistency?.mode).toBe("Model");
    expect(reviewed.intakeConsistency?.promptChecksum).toBe(
      sha(await readWorkspaceAsset("prompts/intake-consistency-v3.md")),
    );
    expect(reviewed.workflowRuns.at(-1)?.state).toBe("CLARIFICATION_REQUIRED");
  });

  it("invalidates live checks when metadata changes and refuses cached open questions", async () => {
    const project = readyProject();
    project.metadata.demoMode = false;
    let calls = 0;
    const readiness = createDemoProject().readiness!;
    const provider = new MockModelProvider(() => {
      calls++;
      return {
        ...readiness,
        contradictions: [],
        criticalBlockers: [],
        clarificationQuestions: [],
      };
    });
    const checked = await checkIntakeConsistency(project, provider);
    await checkIntakeConsistency(checked, provider);
    expect(calls).toBe(1);
    checked.metadata.riskClassification = "Critical";
    const reviewed = await checkIntakeConsistency(checked, provider);
    expect(calls).toBe(2);
    reviewed.clarificationQuestions.push({
      ...readiness.clarificationQuestions[0]!,
      status: "Open",
    });
    await expect(
      checkIntakeConsistency(reviewed, provider),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(calls).toBe(2);
  });

  it("preserves a Critical provider question colliding with a deterministic discovery ID", async () => {
    const readiness = createDemoProject().readiness!;
    const original = {
      ...readiness.clarificationQuestions[0]!,
      questionId: "cq-core-problem",
      question: "Which deletion clock governs archived account documents?",
      priority: "Critical" as const,
      purpose: "Source gap" as const,
    };
    const fresh = createDemoStarterProject();
    fresh.metadata.demoMode = false;
    const result = await runLiveModelAction(
      fresh,
      "analyze-readiness",
      new MockModelProvider(() => ({
        ...readiness,
        contradictions: [],
        criticalBlockers: [],
        clarificationQuestions: [original],
      })),
    );
    expect(
      result.clarificationQuestions.find(
        (question) => question.question === original.question,
      ),
    ).toMatchObject({
      ...original,
      questionId: expect.stringMatching(/^cq-provider-/),
      status: "Open",
    });
    expect(
      result.clarificationQuestions.find(
        (question) => question.questionId === "cq-core-problem",
      )?.purpose,
    ).toBe("Problem challenge");
  });

  it("keeps new version history strict and prevents model-selected version numbers", async () => {
    let approved = createDemoProject();
    for (const action of [
      "analyze-readiness",
      "answer-clarification",
      "generate-prd",
      "run-validation",
      "run-review",
      "revise-prd",
      "approve-prd",
    ] as const)
      approved = runDemoAction(approved, action);
    expect(() =>
      startNewVersion(approved, {
        reason: "A justified next release",
        prdVersions: [],
      }),
    ).toThrow();
    expect(() =>
      startNewVersion(createDemoStarterProject(), {
        reason: "A justified next release",
      }),
    ).toThrow("Generate the current draft");
    let next = startNewVersion(approved, {
      reason: "A justified next release",
      outputLanguage: "Spanish",
      scopeNotes: "A narrower digital pilot.",
    });
    const oldVersions = structuredClone(next.prdVersions);
    next.metadata.demoMode = false;
    next = await runLiveModelAction(
      next,
      "analyze-readiness",
      new MockModelProvider(),
    );
    for (const question of next.clarificationQuestions.filter(
      (question) => question.status === "Open",
    ))
      next = runDemoAction(next, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response: "The accountable owner confirms the release scope.",
      });
    const fixture = createSpanishDemoBrd();
    const { changeLog: _log, ...modelDocument } = fixture;
    void _log;
    const generated = await runLiveModelAction(
      next,
      "generate-prd",
      new MockModelProvider(() => ({
        ...modelDocument,
        version: "99.0",
        status: "Approved",
        approval: approved.prd!.approval,
      })),
    );
    expect(generated.prd!.version).toBe("1.1");
    expect(generated.prd!.language).toBe("Spanish");
    expect(generated.prd!.requirements[0]!.requirementStatement).toBe(
      fixture.requirements[0]!.requirementStatement,
    );
    expect(generated.prd!.status).toBe("Draft");
    expect(generated.prd!.approval).toBeNull();
    expect(generated.prdVersions.slice(0, oldVersions.length)).toEqual(
      oldVersions,
    );
    expect(generated.prdVersions.at(-1)!.previousVersionId).toBe(
      oldVersions.at(-1)!.versionId,
    );
  });

  it("retains billed usage and prompt checksum when an adapter returns malformed ok output", async () => {
    const project = createDemoStarterProject();
    project.metadata.demoMode = false;
    project.promptVersions = [];
    const provider: ModelProvider = {
      name: "malformed adapter",
      async generate(request) {
        const result = await new MockModelProvider().generate(request);
        return result.ok ? { ...result, data: null as never } : result;
      },
    };
    try {
      await runLiveModelAction(project, "analyze-readiness", provider);
      throw new Error("Malformed output was accepted");
    } catch (error) {
      expect(error).toBeInstanceOf(LiveModelCallError);
      recordModelFailure(
        project,
        error as LiveModelCallError,
        "test-provenance-failure",
      );
    }
    expect(project.modelUsage.at(-1)).toMatchObject({
      outcome: "Failure",
      promptVersion: "readiness-v4",
    });
    expect(project.promptVersions.at(-1)?.checksum).toBe(
      sha(await readWorkspaceAsset("prompts/readiness-v4.md")),
    );
    expect(project.auditEvents.at(-1)?.correlationId).toBe(
      "test-provenance-failure",
    );
    expect(project.auditEvents.at(-1)?.reason).not.toContain(
      project.sources[0]!.chunks[0]!.text,
    );
  });
});
