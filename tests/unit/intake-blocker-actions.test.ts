import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { POST } from "@/app/api/projects/[projectId]/actions/route";
import { MockModelProvider } from "@/lib/ai";
import { executeProjectAction } from "@/lib/api/project-service";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import { generateCanonicalExports } from "@/lib/exports";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { intakeReconciliationFindings } from "@/lib/validation/intake-reconciliation";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import { runDemoAction } from "@/lib/workflow/run-demo-action";

vi.mock("@/lib/db/projects", () => ({
  getProject: vi.fn(),
  persistProjectSnapshot: vi.fn(),
  deleteProject: vi.fn(),
}));
let project: CanonicalProject;
const actor = {
  actorId: "named-control-owner",
  actorDisplayName: "Named Control Owner",
};
function payload() {
  const blocker = project.intakeBlockers[0]!;
  return {
    blockerId: blocker.blockerId,
    inputFingerprint: blocker.inputFingerprint,
    response:
      "The accountable owner confirms the archive contract already documented in the supplied source.",
    evidence:
      "The owner reviewed the current source contract and confirms the release boundary for this decision.",
    confirmed: true,
    ...actor,
  };
}
async function request(action: string, input: Record<string, unknown>) {
  return POST(
    new Request(
      `http://localhost/api/projects/${project.metadata.projectId}/actions`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, payload: input }),
      },
    ),
    { params: Promise.resolve({ projectId: project.metadata.projectId }) },
  );
}

describe("intake decision API and complete document reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DEMO_MODE", "true");
    const readiness = createDemoProject().readiness!;
    readiness.criticalBlockers = [
      "Confirm the archive behavior with its accountable owner.",
    ];
    readiness.contradictions = [];
    project = runDemoAction(createDemoStarterProject(), "analyze-readiness", {
      readiness,
    });
    const linked = new Set(
      project.intakeBlockers.map((entry) => entry.questionId),
    );
    for (const question of project.clarificationQuestions.filter(
      (entry) => !linked.has(entry.questionId),
    ))
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response:
          "The accountable contributor confirms the documented release boundaries.",
      });
    vi.mocked(getProject).mockImplementation(async () =>
      structuredClone(project),
    );
    vi.mocked(persistProjectSnapshot).mockImplementation(async (snapshot) => {
      project = CanonicalProjectSchema.parse(snapshot);
      return structuredClone(project);
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("requires explicit human confirmation and persists one named decision without model, approval or external writes", async () => {
    const invalid = await request("RESOLVE_INTAKE_BLOCKER", {
      ...payload(),
      confirmed: false,
    });
    expect(invalid.status).toBe(422);
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
    const response = await request("RESOLVE_INTAKE_BLOCKER", payload());
    expect(response.status).toBe(200);
    expect(project.intakeBlockers[0]).toMatchObject({
      status: "Resolved",
      resolutions: [expect.objectContaining(actor)],
    });
    expect(project.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
    expect(project.prd).toBeNull();
    expect(project.approvals).toEqual([]);
    expect(project.modelUsage).toEqual([]);
    expect(persistProjectSnapshot).toHaveBeenCalledTimes(1);
  });

  it("rejects a stale human form at the service boundary before persistence", async () => {
    const oldForm = payload();
    project.metadata.scopeNotes =
      "The accountable owner narrowed the release after the form opened.";
    await expect(
      executeProjectAction(
        project.metadata.projectId,
        "RESOLVE_INTAKE_BLOCKER",
        oldForm,
        { demoMode: true },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
  });

  it("runs draft-only permission, v0.1 human closure, manual prose reconciliation, fresh quality, final approval and gated export", async () => {
    expect(
      (
        await request("OVERRIDE_BLOCKER", {
          rationale:
            "Draft for review while this specific owner decision remains explicitly unresolved.",
          ...actor,
        })
      ).status,
    ).toBe(200);
    expect(project.intakeBlockers[0]!.status).toBe("Open");
    expect(project.intakeDraftOverride?.actorId).toBe(actor.actorId);
    expect((await request("GENERATE_PRD", {})).status).toBe(200);
    const first = structuredClone(project.prdVersions[0]!);
    expect(project.prd).toMatchObject({
      status: "Draft",
      approval: null,
      version: "0.1",
    });
    expect(
      (
        await request("ANSWER_CLARIFICATION", {
          questionId: project.intakeBlockers[0]!.questionId,
          response:
            "A general answer must not bypass the dedicated post-draft resolution flow.",
          disposition: "Answered",
          ...actor,
        })
      ).status,
    ).toBe(409);
    expect(project.intakeBlockers[0]!.status).toBe("Open");
    expect((await request("RESOLVE_INTAKE_BLOCKER", payload())).status).toBe(
      200,
    );
    expect(project.prd!.version).toBe("0.2");
    expect(project.prdVersions[0]).toEqual(first);
    expect(project.qualityReport).toBeNull();
    expect(evaluateCanonicalExportApproval(project).allowed).toBe(false);
    expect(
      (
        await request("APPROVE_PRD", {
          version: project.prd!.version,
          confirmed: true,
        })
      ).status,
    ).toBe(409);
    const section = project.prd!.sections[0]!;
    expect(
      (
        await request("SAVE_PRD", {
          sectionId: section.sectionId,
          content: `${section.content}\nThe accountable archive owner confirms the existing documented archive contract for this release.`,
          changeReason:
            "Reconcile the current first draft with the human archive decision.",
          ...actor,
        })
      ).status,
    ).toBe(200);
    expect(project.prd!.version).toBe("0.3");
    const reviewer = new MockModelProvider(() => ({
      findings: [],
      summary:
        "The independent offline reviewer checked this exact reconciled source-backed draft.",
    }));
    project = await executeProjectAction(
      project.metadata.projectId,
      "RUN_REVIEW",
      {},
      { demoMode: false, modelProvider: reviewer },
    );
    expect(project.workflowRuns.at(-1)!.state).toBe("HUMAN_REVIEW");
    const reconciliation = intakeReconciliationFindings(project)[0]!;
    expect(reconciliation.status).toBe("Open");
    expect(
      (
        await request("OVERRIDE_BLOCKER", {
          findingIds: [reconciliation.findingId],
          rationale:
            "Reviewed the exact current draft prose and confirm it incorporates the recorded archive owner decision.",
          ...actor,
        })
      ).status,
    ).toBe(200);
    expect(intakeReconciliationFindings(project)[0]!.status).toBe("Overridden");
    expect(project.qualityReport!.approvalAllowed).toBe(true);
    expect(
      (
        await request("APPROVE_PRD", {
          version: project.prd!.version,
          confirmed: true,
          approvalRationale:
            "The named reviewer approves this exact reconciled and independently reviewed source-backed document.",
          ...actor,
        })
      ).status,
    ).toBe(200);
    expect(project.prd!.status).toBe("Approved");
    expect(project.prd!.approval!.actorType).toBe("Human");
    expect(intakeReconciliationFindings(project)[0]!.findingId).toBe(
      reconciliation.findingId,
    );
    expect(intakeReconciliationFindings(project)[0]!.status).toBe("Overridden");
    expect(evaluateCanonicalExportApproval(project).allowed).toBe(true);
    const exports = await generateCanonicalExports(
      project,
      new Date().toISOString(),
    );
    expect(
      exports.some((artifact) => artifact.filename.endsWith(".docx")),
    ).toBe(true);
    const approvedBefore = JSON.stringify(project);
    expect((await request("RESOLVE_INTAKE_BLOCKER", payload())).status).toBe(
      409,
    );
    expect(JSON.stringify(project)).toBe(approvedBefore);
    const changed = structuredClone(project);
    changed.prd!.sections[0]!.content +=
      " An unreviewed substantive scope change.";
    expect(intakeReconciliationFindings(changed)[0]!.status).toBe("Open");
    expect(evaluateCanonicalExportApproval(changed).allowed).toBe(false);
    await expect(
      generateCanonicalExports(changed, new Date().toISOString()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
