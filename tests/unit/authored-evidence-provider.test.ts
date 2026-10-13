import type OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import { OpenAIModelProvider } from "@/lib/ai/openai-model-provider";
import { runLiveModelAction } from "@/lib/ai/workflow-orchestrator";
import {
  authoredFixtureWire,
  buildAuthoredEvidenceCatalogue,
} from "@/lib/ai/authored-evidence";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";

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
