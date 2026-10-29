import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
  mkdir,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type OpenAI from "openai";
import { OpenAIModelProvider } from "@/lib/ai/openai-model-provider";
import type { ModelProvider, ModelRequest } from "@/lib/ai/provider";
import { evidenceHash } from "@/lib/ai/authored-evidence";
import { createDemoProject } from "@/fixtures/demo-project";
import { MockModelProvider } from "@/lib/ai";
import { buildAuthoredEvidenceCatalogue } from "@/lib/ai/authored-evidence";
import { CanonicalProjectSchema } from "@/lib/schemas";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import {
  SYNTHETIC_DECISION_ACTOR,
  SyntheticResumeDecisionSchema,
  resumeSyntheticWorkflow,
  validateSyntheticResumeInput,
} from "@/scripts/resume-synthetic-workflow";
import {
  SYNTHETIC_POLICY_VERSION,
  syntheticQuestionAnswer,
  syntheticSmokeProject,
  syntheticOfflineProvider,
} from "@/scripts/smoke-live-workflow";

async function archived() {
  const root = await mkdtemp(path.join(os.tmpdir(), "spec-reviewed-resume-"));
  const sourceArchiveDirectory = path.join(root, "source");
  await mkdir(sourceArchiveDirectory, { mode: 0o700 });
  const fixture = syntheticSmokeProject();
  const input = {
    synthetic: true,
    fixtureVersion: SYNTHETIC_POLICY_VERSION,
    databaseMutation: false,
    fixture,
  };
  let project = runDemoAction(fixture, "analyze-readiness", {
    readiness: {
      ...createDemoProject().readiness!,
      projectId: fixture.metadata.projectId,
      clarificationQuestions: [],
      contradictions: [],
      criticalBlockers: [
        "Confirm the archive timeout and failure behavior.",
        "Confirm the closed request retention clocks.",
      ],
    },
  });
  const linked = new Set(
    project.intakeBlockers.map((entry) => entry.questionId),
  );
  for (const question of project.clarificationQuestions.filter(
    (entry) => entry.status === "Open" && !linked.has(entry.questionId),
  ))
    project = runDemoAction(project, "answer-clarification", {
      questionId: question.questionId,
      disposition: "Answered",
      response: syntheticQuestionAnswer(question),
      actorDisplayName: "Synthetic harness input; not human approval",
    });
  const legacy = JSON.parse(JSON.stringify(project));
  delete legacy.intakeBlockers;
  delete legacy.intakeDraftOverride;
  const hydrated = validateSyntheticResumeInput(input, legacy);
  const catalogue = buildAuthoredEvidenceCatalogue(hydrated);
  const decisions = SyntheticResumeDecisionSchema.parse({
    synthetic: true,
    fixtureVersion: SYNTHETIC_POLICY_VERSION,
    runId: hydrated.workflowRuns[0]!.runId,
    sourceHash: catalogue.sourceHash,
    actor: SYNTHETIC_DECISION_ACTOR,
    decisions: hydrated.intakeBlockers.map((blocker) => {
      const passage = catalogue.choices.find(
        (choice) =>
          choice.reference.sectionHeading ===
          (blocker.description.includes("archive")
            ? "Synthetic policy: archive"
            : "Synthetic policy: retention"),
      )!.reference;
      return {
        blockerId: blocker.blockerId,
        inputFingerprint: blocker.inputFingerprint,
        response: passage.shortEvidenceSnippet,
        evidence: `The test author reviewed the exact ${passage.sectionHeading} passage and confirms it answers this synthetic blocker.`,
        sourceReferences: [passage],
        confirmed: true,
      };
    }),
  });
  const decisionsPath = path.join(root, "reviewed-decisions.json");
  await writeFile(
    path.join(sourceArchiveDirectory, "synthetic-input.json"),
    JSON.stringify(input),
    { mode: 0o600 },
  );
  await writeFile(
    path.join(sourceArchiveDirectory, "canonical-output.json"),
    JSON.stringify(legacy),
    { mode: 0o600 },
  );
  await writeFile(decisionsPath, JSON.stringify(decisions), { mode: 0o600 });
  const options = {
    sourceArchiveDirectory,
    decisionsPath,
    archiveRoot: path.join(root, "resumes"),
    offline: true,
  };
  return { root, options, input, legacy, hydrated, decisions, decisionsPath };
}

describe("opt-in reviewed synthetic workflow resume", () => {
  it("archives exactly the interned SDK schema used by actual provider transport with mandatory V5 leaves and no new calls", async () => {
    const context = await archived();
    try {
      const offline = syntheticOfflineProvider(context.hydrated);
      let activeRequest: ModelRequest<unknown>;
      const create = vi.fn(async () => {
        const result = await offline.generate(activeRequest);
        if (!result.ok) throw new Error("OFFLINE_FIXTURE_FAILED");
        const text = JSON.stringify(result.data);
        return {
          id: "synthetic-sdk-archive-response",
          status: "completed",
          output_text: text,
          output: [
            {
              type: "message",
              role: "assistant",
              content: [{ type: "output_text", text, annotations: [] }],
            },
          ],
          usage: { input_tokens: 50, output_tokens: 20, total_tokens: 70 },
        };
      });
      const sdk = new OpenAIModelProvider({
        model: "synthetic-archive-provider",
        client: { responses: { create } } as unknown as OpenAI,
      });
      const replay: ModelProvider = {
        name: "Offline SDK transport archive proof",
        generate<T>(request: ModelRequest<T>) {
          activeRequest = request;
          return sdk.generate(request);
        },
      };
      const summary = await resumeSyntheticWorkflow({
        ...context.options,
        provider: replay,
      });
      expect(summary).toMatchObject({
        status: "completed",
        calls: 3,
        maximumCalls: 3,
        approvals: 0,
        exportAllowed: false,
        databaseWrites: 0,
        externalWrites: 0,
      });
      expect(create).toHaveBeenCalledTimes(3);
      for (const [index, call] of create.mock.calls.entries()) {
        const parameters = (
          call as unknown as [
            { text: { format: { schema: Record<string, unknown> } } },
          ]
        )[0];
        const archivedRequest = JSON.parse(
          await readFile(
            path.join(
              context.options.archiveRoot,
              summary.resumeId,
              `${index + 1}-request.json`,
            ),
            "utf8",
          ),
        );
        expect(archivedRequest.outputSchema).toEqual(
          parameters.text.format.schema,
        );
        expect(archivedRequest.hashes.outputSchema).toBe(
          evidenceHash(parameters.text.format.schema),
        );
        if (index === 1) {
          expect(archivedRequest.schemaName).toBe("prd_document_evidence_v5");
          expect(archivedRequest.promptVersion).toBe(
            "brd-authoring-evidence-v6",
          );
          expect(archivedRequest.outputSchema.properties).not.toHaveProperty(
            "evidenceBindings",
          );
          for (const kind of [
            "sections",
            "objectives",
            "userJourneys",
            "requirements",
            "dependencies",
            "decisions",
          ])
            expect(
              archivedRequest.outputSchema.properties[kind].items.required,
            ).toContain("referenceHandles");
        }
      }
    } finally {
      await rm(context.root, { recursive: true, force: true });
    }
  });

  it("hydrates legacy blockers and completes actual resolution, consistency, authoring and review offline without changing the source archive or document authority", async () => {
    const context = await archived();
    try {
      const before = await readFile(
        path.join(
          context.options.sourceArchiveDirectory,
          "canonical-output.json",
        ),
        "utf8",
      );
      const result = await resumeSyntheticWorkflow(context.options);
      expect(result).toMatchObject({
        status: "completed",
        calls: 3,
        maximumCalls: 3,
        openBlockers: 0,
        approvals: 0,
        exportAllowed: false,
        databaseWrites: 0,
        externalWrites: 0,
      });
      expect(result.metrics.map((usage) => usage.workflowStep)).toEqual([
        "readiness",
        "authoring",
        "review",
      ]);
      const directory = path.join(context.options.archiveRoot, result.resumeId);
      expect((await stat(directory)).mode & 0o077).toBe(0);
      expect(
        (await stat(path.join(directory, "1-request.json"))).mode & 0o077,
      ).toBe(0);
      const request = JSON.parse(
        await readFile(path.join(directory, "2-request.json"), "utf8"),
      );
      const files = await readdir(directory);
      expect(files.filter((file) => /-request.json$/.test(file))).toHaveLength(
        3,
      );
      expect(files).not.toContain("4-request.json");
      for (const [ordinal, budget] of [
        [1, 8_000],
        [2, 30_000],
        [3, 10_000],
      ]) {
        const bounded = JSON.parse(
          await readFile(
            path.join(directory, `${ordinal}-request.json`),
            "utf8",
          ),
        );
        expect(bounded.maxOutputTokens).toBeLessThanOrEqual(budget!);
      }
      expect(request.hashes.prompt).toMatch(/^[a-f0-9]{64}$/);
      expect(request.hashes.outputSchema).toMatch(/^[a-f0-9]{64}$/);
      const output = CanonicalProjectSchema.parse(
        JSON.parse(
          await readFile(path.join(directory, "canonical-output.json"), "utf8"),
        ),
      );
      expect(output.prd).toMatchObject({ status: "Draft", approval: null });
      expect(
        output.intakeBlockers.every(
          (blocker) =>
            blocker.status === "Resolved" &&
            blocker.resolutions.at(-1)!.actorDisplayName ===
              SYNTHETIC_DECISION_ACTOR.actorDisplayName,
        ),
      ).toBe(true);
      expect(output.approvals).toEqual([]);
      expect(output.sources).toEqual(context.hydrated.sources);
      expect(
        await readFile(
          path.join(
            context.options.sourceArchiveDirectory,
            "canonical-output.json",
          ),
          "utf8",
        ),
      ).toBe(before);
      expect(JSON.stringify(result)).not.toContain(
        context.decisions.decisions[0]!.response,
      );
      expect(JSON.stringify(result)).not.toContain(
        context.hydrated.sources[0]!.chunks[0]!.text,
      );
    } finally {
      await rm(context.root, { recursive: true, force: true });
    }
  });

  it("retains unreviewed blockers and makes no provider calls after an incomplete explicit decision file", async () => {
    const context = await archived();
    try {
      context.decisions.decisions = context.decisions.decisions.slice(0, 1);
      await writeFile(
        context.decisionsPath,
        JSON.stringify(context.decisions),
        { mode: 0o600 },
      );
      let calls = 0;
      const result = await resumeSyntheticWorkflow({
        ...context.options,
        provider: new MockModelProvider(() => {
          calls += 1;
          return {};
        }),
      });
      expect(result).toMatchObject({
        status: "needs_clarification",
        calls: 0,
        openBlockers: 1,
        approvals: 0,
        exportAllowed: false,
      });
      expect(calls).toBe(0);
    } finally {
      await rm(context.root, { recursive: true, force: true });
    }
  });

  it("keeps newly raised consistency questions Open and stops before authoring", async () => {
    const context = await archived();
    try {
      const readiness = createDemoProject().readiness!;
      const provider = new MockModelProvider(() => ({
        ...readiness,
        contradictions: [],
        criticalBlockers: [],
        clarificationQuestions: [
          {
            ...readiness.clarificationQuestions[0]!,
            sourceReferences: [],
            stakeholderId: null,
            questionId: "new-consistency-owner-question",
            question:
              "Which new source exception requires the accountable owner's decision?",
            purpose: "Contradiction",
            status: "Answered",
          },
        ],
      }));
      const result = await resumeSyntheticWorkflow({
        ...context.options,
        provider,
      });
      expect(result).toMatchObject({
        status: "needs_clarification",
        calls: 1,
        openQuestions: 1,
        approvals: 0,
        exportAllowed: false,
      });
      expect(
        result.metrics.some((usage) => usage.workflowStep === "authoring"),
      ).toBe(false);
      const output = CanonicalProjectSchema.parse(
        JSON.parse(
          await readFile(
            path.join(
              context.options.archiveRoot,
              result.resumeId,
              "canonical-output.json",
            ),
            "utf8",
          ),
        ),
      );
      expect(output.prd).toBeNull();
      expect(output.clarificationQuestions.at(-1)).toMatchObject({
        status: "Open",
        purpose: "Contradiction",
      });
    } finally {
      await rm(context.root, { recursive: true, force: true });
    }
  });

  it.each([
    "run",
    "source",
    "unknown",
    "stale",
    "duplicate",
    "quote",
    "actor",
    "confirmed",
  ] as const)(
    "rejects %s decision input before any provider call or retained partial resolution",
    async (kind) => {
      const context = await archived();
      try {
        const invalid = JSON.parse(JSON.stringify(context.decisions));
        if (kind === "run") invalid.runId = `run-smoke-${"1".repeat(36)}`;
        if (kind === "source") invalid.sourceHash = "0".repeat(64);
        if (kind === "unknown")
          invalid.decisions[1].blockerId = "unknown-synthetic-blocker";
        if (kind === "stale")
          invalid.decisions[1].inputFingerprint = "0".repeat(64);
        if (kind === "duplicate") invalid.decisions[1] = invalid.decisions[0];
        if (kind === "quote")
          invalid.decisions[1].sourceReferences[0].shortEvidenceSnippet =
            "An unsupported synthetic paraphrase that is absent from policy.";
        if (kind === "actor")
          invalid.actor.actorDisplayName = "A real customer reviewer";
        if (kind === "confirmed") invalid.decisions[1].confirmed = false;
        await writeFile(context.decisionsPath, JSON.stringify(invalid), {
          mode: 0o600,
        });
        let calls = 0;
        const result = await resumeSyntheticWorkflow({
          ...context.options,
          provider: new MockModelProvider(() => {
            calls += 1;
            return {};
          }),
        });
        expect(result.status).toBe("failed");
        expect(result.calls).toBe(0);
        expect(calls).toBe(0);
        expect(result.openBlockers).toBe(2);
        const output = CanonicalProjectSchema.parse(
          JSON.parse(
            await readFile(
              path.join(
                context.options.archiveRoot,
                result.resumeId,
                "canonical-output.json",
              ),
              "utf8",
            ),
          ),
        );
        expect(
          output.intakeBlockers.every(
            (blocker) =>
              blocker.status === "Open" && blocker.resolutions.length === 0,
          ),
        ).toBe(true);
        expect(output.approvals).toEqual([]);
      } finally {
        await rm(context.root, { recursive: true, force: true });
      }
    },
  );

  it("refuses real or changed source/scope projects and injected preexisting answer content", async () => {
    const context = await archived();
    try {
      const invalidProject = structuredClone(context.legacy);
      invalidProject.metadata.projectId = "project-real-client";
      expect(() =>
        validateSyntheticResumeInput(context.input, invalidProject),
      ).toThrow("SCOPE_INVALID");
      const changedSource = structuredClone(context.legacy);
      changedSource.sources[0].chunks[0].text +=
        " Additional unreviewed policy.";
      expect(() =>
        validateSyntheticResumeInput(context.input, changedSource),
      ).toThrow("SCOPE_INVALID");
      const changedScope = structuredClone(context.legacy);
      changedScope.metadata.scopeNotes += " Additional unreviewed scope.";
      expect(() =>
        validateSyntheticResumeInput(context.input, changedScope),
      ).toThrow("SCOPE_INVALID");
      const injected = structuredClone(context.legacy);
      injected.clarificationAnswers[0].response =
        "This answer contains unrelated user project data rather than handcrafted fixture input.";
      expect(() =>
        validateSyntheticResumeInput(context.input, injected),
      ).toThrow("SCOPE_INVALID");
      const forgedFixture = structuredClone(context.input);
      forgedFixture.fixture.sources[0]!.chunks[0]!.text +=
        " Different policy masquerading as v2.";
      expect(() =>
        validateSyntheticResumeInput(forgedFixture, context.legacy),
      ).toThrow("SCOPE_INVALID");
    } finally {
      await rm(context.root, { recursive: true, force: true });
    }
  });

  it("retains rejected provider usage and prompt provenance and stops after one invalid consistency evidence selection", async () => {
    const context = await archived();
    try {
      const readiness = createDemoProject().readiness!;
      const {
        sourceReferences: _refs,
        status: _status,
        ...question
      } = readiness.clarificationQuestions[0]!;
      void _refs;
      void _status;
      const {
        contradictions: _conflicts,
        criticalBlockers: _blockers,
        ...report
      } = readiness;
      void _conflicts;
      void _blockers;
      const provider = new MockModelProvider(() => ({
        ...report,
        assessments: [],
        clarificationQuestions: [
          {
            ...question,
            questionId: "unknown-model-evidence",
            stakeholderId: null,
            referenceHandles: ["ev-invented-policy"],
          },
        ],
      }));
      const result = await resumeSyntheticWorkflow({
        ...context.options,
        provider,
      });
      expect(result).toMatchObject({
        status: "failed",
        calls: 1,
        errorCode: "MALFORMED_OUTPUT",
        approvals: 0,
        exportAllowed: false,
      });
      expect(result.metrics).toHaveLength(1);
      expect(result.metrics[0]!.outcome).toBe("Failure");
      const directory = path.join(context.options.archiveRoot, result.resumeId);
      const proof = JSON.parse(
        await readFile(
          path.join(directory, "rejected-model-provenance.json"),
          "utf8",
        ),
      );
      expect(proof.rejectedCalls[0].promptRecord).toMatchObject({
        version: "intake-consistency-v4",
        checksum: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
      expect(await readdir(directory)).not.toContain("2-request.json");
      expect(JSON.stringify(result)).not.toContain("ev-invented-policy");
    } finally {
      await rm(context.root, { recursive: true, force: true });
    }
  });
});
