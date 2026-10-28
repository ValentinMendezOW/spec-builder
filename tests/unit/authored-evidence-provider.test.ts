import type OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import { createSpanishDemoBrd } from "@/fixtures/demo-brd-spanish";
import { OpenAIModelProvider } from "@/lib/ai/openai-model-provider";
import { runLiveModelAction } from "@/lib/ai/workflow-orchestrator";
import {
  authoredFixtureWire,
  buildAuthoredEvidenceCatalogue,
} from "@/lib/ai/authored-evidence";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";
import { loadWorkspacePrompt } from "@/lib/ai/workspace-assets";

function readyFixture() {
  const project = createDemoProject();
  const document = project.prd!;
  project.prd = null;
  project.prdVersions = [];
  project.readiness = null;
  project.intakeBlockers = [];
  project.intakeDraftOverride = null;
  project.clarificationQuestions = [];
  project.clarificationAnswers = [];
  project.modelUsage = [];
  project.approvals = [];
  project.promptVersions = [];
  project.metadata.demoMode = false;
  project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
  const catalogue = buildAuthoredEvidenceCatalogue(project);
  return { project, wire: authoredFixtureWire(document, catalogue) };
}
function completed(output: unknown) {
  const text = JSON.stringify(output);
  return {
    id: "synthetic-authored-response",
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
}
function provider(create: ReturnType<typeof vi.fn>) {
  return new OpenAIModelProvider({
    model: "synthetic-provider-model",
    client: { responses: { create } } as unknown as OpenAI,
  });
}

describe("authored evidence through the real SDK parser", () => {
  it("passes the selected Spanish language to authoring and retains actual Spanish prose with literal evidence", async () => {
    const { project } = readyFixture();
    project.metadata.outputLanguage = "Spanish";
    // An existing prompt record is historical provenance, never edited in place.
    const historical = await loadWorkspacePrompt(
      project,
      "prompts/brd-authoring-evidence-v5.md",
      "authoring",
    );
    const previousPrompts = structuredClone(project.promptVersions);
    const previousSources = structuredClone(project.sources);
    const authored = createSpanishDemoBrd();
    const expectedRequirement = authored.requirements[0]!;
    for (const section of authored.sections) section.requirementIds = [];
    const catalogue = buildAuthoredEvidenceCatalogue(project);
    const wire = authoredFixtureWire(authored, catalogue);
    const expectedReferences = wire.requirements[0]!.referenceHandles.map(
      (handle) =>
        catalogue.choices.find((choice) => choice.handle === handle)!.reference,
    );
    const create = vi.fn().mockResolvedValue(completed(wire));

    const result = await runLiveModelAction(
      project,
      "generate-prd",
      provider(create),
    );

    expect(create).toHaveBeenCalledTimes(1);
    const parameters = create.mock.calls[0]![0];
    expect(JSON.parse(parameters.input).project.outputLanguage).toBe("Spanish");
    expect(parameters.instructions).toContain("`project.outputLanguage`");
    expect(parameters.instructions).toContain(
      "Write every authored narrative field in that language",
    );
    expect(parameters.instructions).toContain(
      "never translate or paraphrase that evidence",
    );
    expect(parameters.instructions).toContain("schema enum values");
    expect(result.prd).toMatchObject({
      language: "Spanish",
      promptVersion: "brd-authoring-evidence-v6",
      status: "Draft",
      approval: null,
    });
    expect(result.prd!.sections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sectionId: "executive-summary",
          title: "Resumen ejecutivo",
          content: authored.sections.find(
            (section) => section.sectionId === "executive-summary",
          )!.content,
        }),
      ]),
    );
    expect(result.prd!.requirements[0]).toMatchObject({
      requirementId: expectedRequirement.requirementId,
      title: expectedRequirement.title,
      requirementStatement: expectedRequirement.requirementStatement,
      rationale: expectedRequirement.rationale,
      category: expectedRequirement.category,
      humanApprovalStatus: "Not approved",
      acceptanceCriteria: expectedRequirement.acceptanceCriteria,
    });
    const linkedRequirementIds = new Set(
      result.prd!.sections.flatMap((section) => section.requirementIds),
    );
    expect(
      result.prd!.requirements.every((requirement) =>
        linkedRequirementIds.has(requirement.requirementId),
      ),
    ).toBe(true);
    expect(result.sources).toEqual(previousSources);
    expect(result.prd!.requirements[0]!.sourceReferences).toEqual(
      expectedReferences,
    );
    expect(
      result
        .prd!.requirements.flatMap(
          (requirement) => requirement.sourceReferences,
        )
        .every((reference) => isExactReadinessReference(result, reference)),
    ).toBe(true);
    expect(result.promptVersions).toEqual(
      expect.arrayContaining(previousPrompts),
    );
    expect(result.promptVersions).toContainEqual(historical.record);
    expect(result.promptVersions.at(-1)).toMatchObject({
      version: "brd-authoring-evidence-v6",
      checksum: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(project.prd).toBeNull();
    expect(project.promptVersions).toEqual(previousPrompts);
    expect(result.approvals).toEqual([]);
  });

  it.each([
    { requested: "Spanish", returned: "English" },
    { requested: "English", returned: "Spanish" },
  ] as const)(
    "rejects an explicit $returned response to a $requested request instead of relabeling it",
    async ({ requested, returned }) => {
      const { project, wire } = readyFixture();
      project.metadata.outputLanguage = requested;
      wire.language = returned;
      const previous = structuredClone(project);
      const create = vi.fn().mockResolvedValue(completed(wire));

      await expect(
        runLiveModelAction(project, "generate-prd", provider(create)),
      ).rejects.toMatchObject({
        providerCode: "MALFORMED_OUTPUT",
        usage: {
          inputTokens: 50,
          outputTokens: 20,
          totalTokens: 70,
          retryCount: 0,
          outcome: "Failure",
        },
        promptRecord: { version: "brd-authoring-evidence-v6" },
      });
      expect(create).toHaveBeenCalledTimes(1);
      expect(project).toEqual(previous);
      expect(project.prd).toBeNull();
      expect(project.prdVersions).toEqual([]);
      expect(project.approvals).toEqual([]);
    },
  );

  it("transports only evidence bindings and expands exact canonical citations with hash provenance", async () => {
    const { project, wire } = readyFixture();
    const create = vi.fn().mockResolvedValue(completed(wire));
    const result = await runLiveModelAction(
      project,
      "generate-prd",
      provider(create),
    );
    expect(create).toHaveBeenCalledTimes(1);
    const parameters = create.mock.calls[0]![0];
    expect(parameters.text.format).toMatchObject({
      type: "json_schema",
      strict: true,
      name: "prd_document_evidence_v5",
    });
    expect(parameters.text.format.schema.properties).not.toHaveProperty(
      "evidenceBindings",
    );
    expect(
      parameters.text.format.schema.properties.sections.items.required,
    ).toContain("referenceHandles");
    expect(parameters.text.format.schema.properties).not.toHaveProperty(
      "approval",
    );
    const input = JSON.parse(parameters.input);
    expect(input.evidenceCatalogue.choices.length).toBeGreaterThan(0);
    expect(result.prd).toMatchObject({ status: "Draft", approval: null });
    expect(result.approvals).toEqual([]);
    expect(
      result
        .prd!.requirements.flatMap(
          (requirement) => requirement.sourceReferences,
        )
        .every((reference) => isExactReadinessReference(result, reference)),
    ).toBe(true);
    const event = result.auditEvents.find(
      (entry) => entry.actorId === "evidence-resolver-v1",
    )!;
    for (const key of [
      "sourceHash",
      "catalogueHash",
      "wireOutputHash",
      "canonicalOutputHash",
    ])
      expect(event.metadata[key]).toMatch(/^[a-f0-9]{64}$/);
    expect(event.metadata).not.toHaveProperty("sourceReferences");
    expect(result.modelUsage.at(-1)).toMatchObject({
      inputTokens: 50,
      outputTokens: 20,
      retryCount: 0,
      outcome: "Success",
    });
    expect(project.prd).toBeNull();
  });

  it("retains billed usage when unknown evidence is rejected and never applies the draft", async () => {
    const { project, wire } = readyFixture();
    wire.sections[0]!.referenceHandles = ["ev-fabricated"];
    const create = vi.fn().mockResolvedValue(completed(wire));
    await expect(
      runLiveModelAction(project, "generate-prd", provider(create)),
    ).rejects.toMatchObject({
      providerCode: "MALFORMED_OUTPUT",
      usage: {
        inputTokens: 100,
        outputTokens: 40,
        totalTokens: 140,
        retryCount: 1,
        outcome: "Failure",
      },
    });
    expect(create).toHaveBeenCalledTimes(2);
    expect(project.prd).toBeNull();
    expect(project.prdVersions).toEqual([]);
    expect(project.approvals).toEqual([]);
  });

  it("refuses a legacy ready status with unresolved blockers before paying for a provider call", async () => {
    const { project, wire } = readyFixture();
    project.readiness = createDemoProject().readiness;
    project.readiness!.criticalBlockers = [
      "The accountable owner must decide which retention trigger applies.",
    ];
    const create = vi.fn().mockResolvedValue(completed(wire));
    await expect(
      runLiveModelAction(project, "generate-prd", provider(create)),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(create).not.toHaveBeenCalled();
    expect(project.intakeBlockers).toEqual([]);
    expect(project.prd).toBeNull();
  });
});
