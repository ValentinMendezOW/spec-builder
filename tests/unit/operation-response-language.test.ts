import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { MockModelProvider, runLiveModelAction } from "@/lib/ai";
import { suggestClarificationAnswer } from "@/lib/ai/clarification-suggestion";
import { suggestClarificationBatch } from "@/lib/ai/clarification-batch";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import { expandReviewContext } from "@/lib/ai/review-context";
import { executeProjectAction } from "@/lib/api/project-service";
import {
  OperationLanguagePayloadSchema,
  RevisionPayloadSchema,
  ClarificationPayloadSchema,
  ResolveIntakeBlockerPayloadSchema,
} from "@/lib/api/intake-payloads";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { ClarificationBatchRequestSchema } from "@/lib/schemas/clarification-batch";
import {
  demoReadinessInLanguage,
  demoReviewFindingInLanguage,
} from "@/lib/workflow/operation-narrative-language";
import { POST as action } from "@/app/api/projects/[projectId]/actions/route";
import { POST as readiness } from "@/app/api/projects/[projectId]/readiness/route";
import { POST as review } from "@/app/api/projects/[projectId]/review/route";

vi.mock("@/lib/db/projects", () => ({
  getProject: vi.fn(),
  persistProjectSnapshot: vi.fn(),
  deleteProject: vi.fn(),
}));
let saved: CanonicalProject;
const context = { params: Promise.resolve({ projectId: "demo" }) };
function request(path: string, body: unknown) {
  return new Request(`http://localhost/api/projects/demo/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });
}
function ready() {
  const project = createDemoStarterProject();
  project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
  project.metadata.demoMode = false;
  project.clarificationQuestions = [];
  project.clarificationAnswers = [];
  project.intakeBlockers = [];
  return project;
}
beforeEach(() => {
  vi.clearAllMocks();
  saved = createDemoStarterProject();
  vi.mocked(getProject).mockImplementation(async () => structuredClone(saved));
  vi.mocked(persistProjectSnapshot).mockImplementation(async (project) => {
    saved = CanonicalProjectSchema.parse(project);
    return structuredClone(saved);
  });
});

describe("operation response language boundaries and provenance", () => {
  it.each(["English", "Spanish"] as const)(
    "accepts only the optional canonical %s operation language",
    (responseLanguage) => {
      expect(
        OperationLanguagePayloadSchema.parse({ responseLanguage }),
      ).toEqual({ responseLanguage });
      expect(RevisionPayloadSchema.parse({ responseLanguage })).toEqual({
        responseLanguage,
        findingIds: [],
      });
      expect(OperationLanguagePayloadSchema.parse({})).toEqual({});
      expect(
        OperationLanguagePayloadSchema.safeParse({ responseLanguage: "es" })
          .success,
      ).toBe(false);
      expect(
        OperationLanguagePayloadSchema.safeParse({
          responseLanguage,
          outputLanguage: "Spanish",
        }).success,
      ).toBe(false);
      expect(
        ClarificationPayloadSchema.safeParse({
          questionId: "question",
          response: "Literal human answer",
          responseLanguage,
        }).success,
      ).toBe(true);
      expect(
        ResolveIntakeBlockerPayloadSchema.shape.responseLanguage.parse(
          responseLanguage,
        ),
      ).toBe(responseLanguage);
    },
  );

  it("validates direct readiness and review routes without changing the saved document language", async () => {
    const sourceCopy = structuredClone(saved.sources);
    const result = await readiness(
      request("readiness", { responseLanguage: "Spanish" }),
      context,
    );
    expect(result.status).toBe(200);
    expect(saved.metadata.outputLanguage).toBe("English");
    expect(saved.readiness!.clarificationQuestions[0]!.question).toMatch(/^¿/);
    expect(saved.sources).toEqual(sourceCopy);
    const invalid = await readiness(
      request("readiness", { responseLanguage: "French" }),
      context,
    );
    expect(invalid.status).toBe(422);

    saved = createDemoProject();
    saved.workflowRuns.at(-1)!.state = "DETERMINISTIC_VALIDATION";
    saved.prd!.approval = null;
    saved.prd!.status = "Draft";
    // Existing findings are historical records; exercise a newly generated review.
    saved.reviewFindings = [];
    saved.qualityReport = null;
    const previous = structuredClone(saved.prd!);
    const reviewed = await review(
      request("review", { responseLanguage: "Spanish" }),
      context,
    );
    expect(reviewed.status).toBe(200);
    expect(saved.metadata.outputLanguage).toBe("English");
    expect(saved.prd!.language).toBe("English");
    expect(saved.prd!.sections).toEqual(previous.sections);
    expect(saved.prd!.requirements).toEqual(previous.requirements);
    expect(
      saved.reviewFindings.some((finding) =>
        /Las fuentes del piloto|El BRD necesita/.test(finding.explanation),
      ),
    ).toBe(true);
  });

  it("accepts action locale and rejects unsupported values before persistence", async () => {
    const invalid = await action(
      request("actions", {
        action: "RUN_READINESS",
        payload: { responseLanguage: "es" },
      }),
      context,
    );
    expect(invalid.status).toBe(422);
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
    const result = await action(
      request("actions", {
        action: "RUN_READINESS",
        payload: { responseLanguage: "Spanish" },
      }),
      context,
    );
    expect(result.status).toBe(200);
    expect(saved.readiness!.clarificationQuestions[0]!.question).toMatch(/^¿/);
    expect(saved.metadata.outputLanguage).toBe("English");
  });

  it("carries UI locale to live readiness and review while keeping metadata, sources and BRD literal", async () => {
    const source = createDemoStarterProject();
    source.metadata.demoMode = false;
    const sources = structuredClone(source.sources);
    const spanish = demoReadinessInLanguage(
      createDemoProject().readiness!,
      "Spanish",
    );
    const analyzed = await runLiveModelAction(
      source,
      "analyze-readiness",
      new MockModelProvider((input) => {
        const body = JSON.parse(input.input);
        expect(body.responseLanguage).toBe("Spanish");
        expect(body.project.outputLanguage).toBe("English");
        expect(input.promptVersion).toBe("readiness-v5");
        expect(input.systemPrompt).toContain(
          "independent of `project.outputLanguage`",
        );
        return spanish;
      }),
      { responseLanguage: "Spanish" },
    );
    expect(analyzed.metadata.outputLanguage).toBe("English");
    expect(analyzed.sources).toEqual(sources);
    expect(analyzed.readiness!.clarificationQuestions[0]!.question).toBe(
      spanish.clarificationQuestions[0]!.question,
    );

    const project = createDemoProject();
    project.workflowRuns.at(-1)!.state = "DETERMINISTIC_VALIDATION";
    const before = structuredClone(project);
    const finding = demoReviewFindingInLanguage(
      project.reviewFindings.find((item) => item.source === "Model review")!,
      "Spanish",
    );
    const reviewed = await runLiveModelAction(
      project,
      "run-review",
      new MockModelProvider((input) => {
        const body = expandReviewContext(JSON.parse(input.input)) as {
          responseLanguage: string;
          project: { outputLanguage: string };
          prd: unknown;
        };
        expect(body.responseLanguage).toBe("Spanish");
        expect(body.project.outputLanguage).toBe("English");
        expect(body.prd).toEqual(before.prd);
        expect(input.promptVersion).toBe("brd-independent-review-v5");
        return {
          findings: [finding],
          summary: "Revisión en español de un BRD guardado en inglés.",
        };
      }),
      { responseLanguage: "Spanish" },
    );
    expect(reviewed.prd).toEqual(before.prd);
    expect(reviewed.prdVersions).toEqual(before.prdVersions);
    expect(reviewed.sources).toEqual(before.sources);
    expect(reviewed.metadata.outputLanguage).toBe("English");
    expect(
      reviewed.reviewFindings.some(
        (item) => item.explanation === finding.explanation,
      ),
    ).toBe(true);
  });

  it("keeps generation document language separate from response locale at the service boundary", async () => {
    saved = ready();
    const beforeSources = structuredClone(saved.sources);
    const result = await executeProjectAction(
      "demo",
      "GENERATE_PRD",
      { responseLanguage: "Spanish" },
      {
        demoMode: false,
        modelProvider: new MockModelProvider((input) => {
          const body = JSON.parse(input.input);
          expect(body.responseLanguage).toBe("Spanish");
          expect(body.project.outputLanguage).toBe("English");
          return createDemoProject().prd;
        }),
      },
    );
    expect(result.metadata.outputLanguage).toBe("English");
    expect(result.prd!.language).toBe("English");
    expect(result.prd!.requirements[0]!.requirementStatement).toBe(
      createDemoProject().prd!.requirements[0]!.requirementStatement,
    );
    expect(result.sources).toEqual(beforeSources);
    expect(result.approvals).toEqual([]);
  });

  it("passes locale to consistency and suggestions without rewriting metadata or human input", async () => {
    const project = ready();
    const before = structuredClone(project);
    const analysis = demoReadinessInLanguage(
      createDemoProject().readiness!,
      "Spanish",
    );
    analysis.clarificationQuestions = [];
    analysis.contradictions = [];
    analysis.criticalBlockers = [];
    const checked = await checkIntakeConsistency(
      project,
      new MockModelProvider((input) => {
        const body = JSON.parse(input.input);
        expect(body.responseLanguage).toBe("Spanish");
        expect(body.metadata.outputLanguage).toBe("English");
        expect(input.promptVersion).toBe("intake-consistency-v4");
        return analysis;
      }),
      "locale-test",
      "Spanish",
    );
    expect(checked.metadata.outputLanguage).toBe("English");
    expect(checked.sources).toEqual(before.sources);
    expect(checked.clarificationAnswers).toEqual(before.clarificationAnswers);

    const question = {
      ...createDemoProject().clarificationQuestions[0]!,
      status: "Open" as const,
      sourceReferences: [],
    };
    project.workflowRuns.at(-1)!.state = "CLARIFICATION_REQUIRED";
    project.clarificationQuestions = [question];
    const provider = new MockModelProvider((input) => {
      const body = JSON.parse(input.input);
      expect(body.responseLanguage).toBe("Spanish");
      expect(body.project.outputLanguage).toBe("English");
      expect(input.systemPrompt).toContain("exact source/human quotations");
      const draft = {
        suggestion:
          "El responsable debe confirmar la decisión respaldada por las fuentes.",
        basis: "Proposed assumption",
        rationale: "La propuesta requiere revisión humana.",
        referenceHandles: [],
      };
      return input.schemaName === "clarification_batch_suggestions_v1"
        ? { suggestions: [{ ...draft, questionIndex: 0 }] }
        : draft;
    });
    const single = await suggestClarificationAnswer(
      project,
      question,
      provider,
      "Spanish",
    );
    const batch = await suggestClarificationBatch(
      project,
      { questionIds: [question.questionId], responseLanguage: "Spanish" },
      provider,
    );
    expect(single.suggestion).toMatch(/^El responsable/);
    expect(batch.suggestions[0]!.suggestion).toBe(single.suggestion);
    expect(project.metadata.outputLanguage).toBe("English");
    expect(project.clarificationQuestions[0]).toEqual(question);
    expect(project.clarificationAnswers).toEqual(before.clarificationAnswers);
    expect(project.prd).toBeNull();
    expect(project.approvals).toEqual([]);
    expect(
      ClarificationBatchRequestSchema.safeParse({
        questionIds: [question.questionId],
        outputLanguage: "English",
        responseLanguage: "Spanish",
      }).success,
    ).toBe(false);
  });
});
