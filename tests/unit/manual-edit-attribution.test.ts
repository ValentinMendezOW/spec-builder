import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import { POST as projectAction } from "@/app/api/projects/[projectId]/actions/route";
import { PATCH as editPrd } from "@/app/api/projects/[projectId]/prd/route";
import { PrdEditPayloadSchema } from "@/lib/api/prd-edit-schema";
import { executeProjectAction } from "@/lib/api/project-service";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";

vi.mock("@/lib/db/projects", () => ({
  getProject: vi.fn(),
  persistProjectSnapshot: vi.fn(),
  deleteProject: vi.fn(),
}));

const actor = {
  actorId: "mariana-lopez",
  actorDisplayName: "Mariana López, Business Analyst",
};

let project: CanonicalProject;

function requirementEdit() {
  const requirement = project.prd!.requirements[0]!;
  return {
    requirementId: requirement.requirementId,
    description: `${requirement.requirementStatement} Confirmed by the reviewer.`,
    changeReason: "Clarify the reviewed requirement",
  };
}

function context() {
  return {
    params: Promise.resolve({ projectId: project.metadata.projectId }),
  };
}

function request(payload: Record<string, unknown>, action = false) {
  return new Request("http://localhost/api/projects/review/prd", {
    method: action ? "POST" : "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(action ? { action: "SAVE_PRD", payload } : payload),
  });
}

describe("manual BRD edit actor attribution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DEMO_MODE", "false");
    project = createDemoProject();
    project.metadata.demoMode = false;
    project.workflowRuns.at(-1)!.state = "HUMAN_REVIEW";
    vi.mocked(getProject).mockImplementation(async () =>
      structuredClone(project),
    );
    vi.mocked(persistProjectSnapshot).mockImplementation(async (snapshot) =>
      CanonicalProjectSchema.parse(snapshot),
    );
  });

  afterEach(() => vi.unstubAllEnvs());

  it("accepts a validated named actor for requirement, citation, and section edits", () => {
    const payloads = [
      requirementEdit(),
      { requirementId: "REQ-FUN-001", sourceChunkId: "source-chunk-001" },
      { sectionId: "section-summary", content: "Reviewed summary content" },
    ];
    for (const payload of payloads) {
      expect(
        PrdEditPayloadSchema.parse({
          ...payload,
          actorId: ` ${actor.actorId} `,
          actorDisplayName: ` ${actor.actorDisplayName} `,
        }),
      ).toMatchObject(actor);
    }
  });

  it("attributes a live named edit consistently in history, audit, and workflow transition", async () => {
    const response = await projectAction(
      request({ ...requirementEdit(), ...actor }, true),
      context(),
    );
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as { data: CanonicalProject };
    expect(data.metadata.demoMode).toBe(false);
    expect(data.prdVersions.at(-1)?.actor).toBe(actor.actorDisplayName);
    expect(data.auditEvents.at(-1)).toMatchObject({
      actorType: "Human",
      actorId: actor.actorId,
      actorDisplayName: actor.actorDisplayName,
      identityKind: "local-declared",
    });
    expect(data.workflowRuns.at(-1)?.transitions.at(-1)).toMatchObject({
      previousState: "HUMAN_REVIEW",
      newState: "REVISION_REQUIRED",
      actorType: "Human",
      actorId: actor.actorId,
    });
    expect(data.auditEvents.at(-2)).toMatchObject({
      actorId: actor.actorId,
      metadata: { actorDisplayName: actor.actorDisplayName },
    });
    expect(data.approvals).toEqual([]);
    expect(data.prd?.approval).toBeNull();
    expect(project.prdVersions.at(-1)?.actor).not.toBe(actor.actorDisplayName);
  });

  it("records an unknown author when a legacy edit supplies no display name", async () => {
    const response = await editPrd(request(requirementEdit()), context());
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as { data: CanonicalProject };
    expect(data.prdVersions.at(-1)?.actor).toBe("Not recorded");
    expect(data.auditEvents.at(-1)).toMatchObject({
      actorId: "unrecorded",
      actorDisplayName: null,
      identityKind: "unknown",
    });
    expect(data.prdVersions.at(-1)?.actor).not.toContain("Demo");
  });

  it("retains an explicitly supplied demo actor without changing approval authority", async () => {
    const edited = await executeProjectAction(
      project.metadata.projectId,
      "SAVE_PRD",
      {
        ...requirementEdit(),
        actorId: "demo-reviewer",
        actorDisplayName: "Demo human reviewer",
      },
      { demoMode: true },
    );
    expect(edited.prdVersions.at(-1)?.actor).toBe("Demo human reviewer");
    expect(edited.auditEvents.at(-1)?.actorId).toBe("demo-reviewer");
    expect(edited.approvals).toEqual([]);
    expect(edited.prd?.approval).toBeNull();
  });

  it.each([
    { actorDisplayName: "   " },
    { actorDisplayName: "a".repeat(201) },
    { actorDisplayName: null },
    { actorId: "   " },
    { actorId: "a".repeat(161) },
    { actorId: "reviewer with spaces" },
    { actorId: "../reviewer" },
    { actorType: "Model" },
  ])("rejects invalid actor input before saving: %j", async (invalidActor) => {
    const response = await editPrd(
      request({ ...requirementEdit(), ...invalidActor }),
      context(),
    );
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
  });

  it("validates actor details at the service boundary as well as the route", async () => {
    await expect(
      executeProjectAction(project.metadata.projectId, "SAVE_PRD", {
        ...requirementEdit(),
        actorDisplayName: " ",
      }),
    ).rejects.toMatchObject({ name: "ZodError" });
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
  });
});
