import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as actions } from "@/app/api/projects/[projectId]/actions/route";
import { POST as review } from "@/app/api/projects/[projectId]/review/route";
import { POST as revision } from "@/app/api/projects/[projectId]/revision/route";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import { curatedDemoClarification } from "@/fixtures/demo-clarification-answers";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";

vi.mock("@/lib/db/projects", () => ({
  getProject: vi.fn(),
  persistProjectSnapshot: vi.fn(),
  deleteProject: vi.fn(),
}));
let project: CanonicalProject;
const context = { params: Promise.resolve({ projectId: "demo" }) };
function request(path: string, payload: unknown) {
  return new Request(`http://localhost/api/projects/demo/${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost",
      "x-correlation-id": "demo-shortcut-correlation",
    },
    body: JSON.stringify(payload),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DEMO_MODE", "true");
  project = createDemoStarterProject();
  vi.mocked(getProject).mockImplementation(async () =>
    structuredClone(project),
  );
  vi.mocked(persistProjectSnapshot).mockImplementation(async (snapshot) => {
    project = CanonicalProjectSchema.parse(snapshot);
    return structuredClone(project);
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("demo-marked operations use normal guarded action endpoints", () => {
  it.each(["RUN_REVIEW", "APPLY_REVISION", "ANSWER_CLARIFICATION"])(
    "rejects %s outside explicit server demo mode",
    async (action) => {
      vi.stubEnv("DEMO_MODE", "false");
      const payload =
        action === "ANSWER_CLARIFICATION"
          ? {
              demoFixture: true,
              questionId: "cq-retention",
              response: "Visible human-confirmed demo proposal.",
              disposition: "Answered",
            }
          : { demoFixture: true };
      const result = await actions(
        request("actions", { action, payload }),
        context,
      );
      expect(result.status).toBe(403);
      expect(result.headers.get("x-correlation-id")).toBe(
        "demo-shortcut-correlation",
      );
      expect((await result.json()).error.message).toContain("DEMO_MODE=true");
      expect(persistProjectSnapshot).not.toHaveBeenCalled();
    },
  );

  it.each(["review", "revision"])(
    "also guards the dedicated %s endpoint",
    async (path) => {
      vi.stubEnv("DEMO_MODE", "false");
      const result = await (path === "review" ? review : revision)(
        request(path, { demoFixture: true }),
        context,
      );
      expect(result.status).toBe(403);
      expect(persistProjectSnapshot).not.toHaveBeenCalled();
    },
  );

  it("validates the marker rather than treating truthy strings as a shortcut", async () => {
    const result = await review(
      request("review", { demoFixture: "true" }),
      context,
    );
    expect(result.status).toBe(422);
    expect(getProject).not.toHaveBeenCalled();
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
  });

  it("uses the ordinary review and revision workflow, marks audit events and never approves the draft", async () => {
    project = runDemoAction(project, "analyze-readiness");
    for (const question of [...project.clarificationQuestions])
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response: curatedDemoClarification(project, question, "English")!
          .suggestion,
      });
    project = runDemoAction(project, "generate-prd");
    const beforeReview = project.auditEvents.length;
    const reviewed = await review(
      request("review", { demoFixture: true }),
      context,
    );
    expect(reviewed.status).toBe(200);
    const newEvents = project.auditEvents.slice(beforeReview);
    expect(newEvents.length).toBeGreaterThan(0);
    expect(
      newEvents.every((event) => event.metadata.demoFixture === true),
    ).toBe(true);
    expect(project.workflowRuns.at(-1)!.state).toBe("REVISION_REQUIRED");
    const beforeRevision = project.auditEvents.length;
    const revised = await revision(
      request("revision", { demoFixture: true }),
      context,
    );
    expect(revised.status).toBe(200);
    expect(
      project.auditEvents
        .slice(beforeRevision)
        .every((event) => event.metadata.demoFixture === true),
    ).toBe(true);
    expect(project.approvals).toEqual([]);
    expect(project.prd!.approval).toBeNull();
    expect(project.prd!.status).not.toBe("Approved");
  });
});
