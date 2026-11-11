import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as suggest } from "@/app/api/projects/[projectId]/clarifications/suggest-batch/route";
import { POST as apply } from "@/app/api/projects/[projectId]/clarifications/batch/route";
import {
  createDemoStarterProject,
  createDemoProject,
} from "@/fixtures/demo-project";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { runDemoAction } from "@/lib/workflow/run-demo-action";

vi.mock("@/lib/db/projects", () => ({
  getProject: vi.fn(),
  persistProjectSnapshot: vi.fn(),
  deleteProject: vi.fn(),
}));
let project: CanonicalProject;
function request(
  operation: "suggest-batch" | "batch",
  payload: unknown,
  foreign = false,
) {
  return new Request(
    `http://localhost/api/projects/demo/clarifications/${operation}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: foreign ? "https://foreign.example" : "http://localhost",
      },
      body: JSON.stringify(payload),
    },
  );
}
const context = { params: Promise.resolve({ projectId: "demo" }) };
afterEach(() => vi.unstubAllEnvs());

beforeEach(() => {
  vi.clearAllMocks();
  project = createDemoStarterProject();
  project.workflowRuns.at(-1)!.state = "CLARIFICATION_REQUIRED";
  const template = createDemoProject().clarificationQuestions[0]!;
  project.clarificationQuestions = [0, 1].map((index) => ({
    ...template,
    questionId: `question-${index}`,
    projectId: project.metadata.projectId,
    purpose: "Source gap",
    status: "Open",
    sourceReferences: [],
  }));
  project.clarificationAnswers = [];
  project.intakeBlockers = [];
  vi.mocked(getProject).mockImplementation(async () =>
    structuredClone(project),
  );
  vi.mocked(persistProjectSnapshot).mockImplementation(async (snapshot) => {
    project = CanonicalProjectSchema.parse(snapshot);
    return structuredClone(project);
  });
});

describe("batch assistance API", () => {
  it("audits explicit demo previews and human confirmation with correlation IDs without approving", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    project = runDemoAction(createDemoStarterProject(), "analyze-readiness");
    const preview = await suggest(
      request("suggest-batch", {
        questionIds: ["cq-core-problem"],
        demoFixture: true,
        outputLanguage: "Spanish",
      }),
      context,
    );
    expect(preview.status).toBe(200);
    const { data, correlationId } = await preview.json();
    expect(data.demoFixture).toBe(true);
    expect(project.auditEvents).toContainEqual(
      expect.objectContaining({
        correlationId,
        metadata: expect.objectContaining({
          demoFixture: true,
          proposalCount: 1,
        }),
      }),
    );
    expect(project.auditEvents.at(-1)?.decision).toMatchObject({
      kind: "proposal",
    });
    expect(
      project.clarificationQuestions.find(
        (question) => question.questionId === "cq-core-problem",
      )!.status,
    ).toBe("Open");
    const response = await apply(
      request("batch", {
        inputFingerprint: data.inputFingerprint,
        demoFixture: true,
        answers: [
          {
            questionId: "cq-core-problem",
            response: data.suggestions[0].suggestion,
            disposition: "Continue with assumption",
            confirmed: true,
          },
        ],
      }),
      context,
    );
    expect(response.status).toBe(200);
    expect(project.auditEvents.at(-1)?.metadata.demoFixture).toBe(true);
    expect(project.prd).toBeNull();
    expect(project.approvals).toEqual([]);
  });

  it.each(["false", undefined])(
    "rejects both demo shortcut endpoints when server mode is %s before reading or writing a project",
    async (mode) => {
      vi.stubEnv("DEMO_MODE", mode);
      const preview = await suggest(
        request("suggest-batch", {
          questionIds: ["cq-core-problem"],
          demoFixture: true,
        }),
        context,
      );
      expect(preview.status).toBe(403);
      expect((await preview.json()).error.message).toContain("DEMO_MODE=true");
      expect(preview.headers.get("x-correlation-id")).toBeTruthy();
      const response = await apply(
        request("batch", {
          inputFingerprint: "a".repeat(64),
          demoFixture: true,
          answers: [
            {
              questionId: "cq-core-problem",
              response: "Explicitly reviewed answer",
              disposition: "Answered",
              confirmed: true,
            },
          ],
        }),
        context,
      );
      expect(response.status).toBe(403);
      expect(getProject).not.toHaveBeenCalled();
      expect(persistProjectSnapshot).not.toHaveBeenCalled();
    },
  );

  it("validates shortcut IDs and confirmation without partial persistence", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    project = runDemoAction(createDemoStarterProject(), "analyze-readiness");
    const result = await suggest(
      request("suggest-batch", {
        questionIds: ["not-a-current-question"],
        demoFixture: true,
      }),
      context,
    );
    expect(result.status).toBe(409);
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
    const invalid = await apply(
      request("batch", {
        inputFingerprint: "a".repeat(64),
        demoFixture: true,
        answers: [
          {
            questionId: "cq-core-problem",
            response: "A reviewable example response",
            disposition: "Answered",
            confirmed: false,
          },
        ],
      }),
      context,
    );
    expect(invalid.status).toBe(422);
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
  });
  it("records proposal provenance without human answers, then records only the explicitly reviewed subset", async () => {
    const preview = await suggest(
      request("suggest-batch", {
        questionIds: ["question-0", "question-1"],
        outputLanguage: "Spanish",
      }),
      context,
    );
    expect(preview.status).toBe(200);
    const { data } = await preview.json();
    expect(data.suggestions).toHaveLength(2);
    expect(data.suggestions[0].suggestion).toContain("Respuesta propuesta");
    expect(project.clarificationAnswers).toEqual([]);
    expect(persistProjectSnapshot).toHaveBeenCalledTimes(1);
    expect(project.auditEvents.at(-1)?.decision?.kind).toBe("proposal");
    const recorded = await apply(
      request("batch", {
        inputFingerprint: data.inputFingerprint,
        answers: [
          {
            questionId: "question-1",
            response:
              "The named owner reviewed this response and confirms its scope.",
            disposition: "Answered",
            confirmed: true,
          },
        ],
        actorId: "ana-owner",
        actorDisplayName: "Ana Owner",
      }),
      context,
    );
    expect(recorded.status).toBe(200);
    expect(project.clarificationAnswers).toMatchObject([
      { questionId: "question-1", answeredBy: "Ana Owner" },
    ]);
    expect(project.clarificationQuestions[0]!.status).toBe("Open");
    expect(project.prd).toBeNull();
    expect(project.approvals).toEqual([]);
    expect(project.modelUsage).toEqual([]);
    expect(persistProjectSnapshot).toHaveBeenCalledTimes(2);
  });

  it("rejects stale batch confirmation without persisting any partial answers", async () => {
    const preview = await suggest(
      request("suggest-batch", { questionIds: ["question-0"] }),
      context,
    );
    const { data } = await preview.json();
    project.metadata.scopeNotes =
      "The scope changed after the review panel opened.";
    const result = await apply(
      request("batch", {
        inputFingerprint: data.inputFingerprint,
        answers: [
          {
            questionId: "question-0",
            response: "The named owner confirms the original reviewed scope.",
            disposition: "Answered",
            confirmed: true,
          },
        ],
      }),
      context,
    );
    expect(result.status).toBe(409);
    expect(persistProjectSnapshot).toHaveBeenCalledTimes(1);
    expect(project.clarificationAnswers).toEqual([]);
    expect(project.clarificationAnswers).toEqual([]);
  });

  it("requires confirmation at the endpoint and blocks cross-origin preview and save", async () => {
    const result = await apply(
      request("batch", {
        inputFingerprint: "a".repeat(64),
        answers: [
          {
            questionId: "question-0",
            response: "The named owner confirms the reviewed scope.",
            disposition: "Answered",
          },
        ],
      }),
      context,
    );
    expect(result.status).toBe(422);
    expect(
      (
        await suggest(
          request("suggest-batch", { questionIds: ["question-0"] }, true),
          context,
        )
      ).status,
    ).toBe(403);
    expect((await apply(request("batch", {}, true), context)).status).toBe(403);
    expect(getProject).not.toHaveBeenCalled();
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
  });
});
