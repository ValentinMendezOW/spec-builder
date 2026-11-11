import { afterAll, describe, expect, it, vi } from "vitest";
import { POST as createProject } from "@/app/api/projects/route";
import { GET as downloadExport } from "@/app/api/projects/[projectId]/exports/[kind]/route";
import { MockModelProvider } from "@/lib/ai";
import { executeProjectAction } from "@/lib/api/project-service";
import {
  deleteProject,
  getProject,
  persistProjectSnapshot,
} from "@/lib/db/projects";
import { prisma } from "@/lib/db/client";
import type { CanonicalProject } from "@/lib/schemas";
import { projectWorkspace } from "@/lib/ux/workspace";
import { nextWorkflowAction } from "@/lib/workflow/next-action";

const ids: string[] = [];
const demo = { demoMode: true };

async function reviewedProject(): Promise<CanonicalProject> {
  const response = await createProject(
    new Request("http://localhost/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Quality handoff regression",
        product: "Digital onboarding",
        businessDomain: "Business accounts",
        businessOwner: "Business sponsor",
        productOwner: "Product Owner",
        targetAudience: ["Applicants"],
        notes: "Named requirements reviewer: Quality handoff reviewer",
      }),
    }),
  );
  expect(response.status).toBe(201);
  const id = ((await response.json()).data as CanonicalProject).metadata
    .projectId;
  ids.push(id);
  const analyzed = await executeProjectAction(id, "RUN_READINESS", {}, demo);
  for (const question of analyzed.clarificationQuestions.filter(
    (item) => item.status === "Open",
  ))
    await executeProjectAction(
      id,
      "ANSWER_CLARIFICATION",
      {
        questionId: question.questionId,
        response:
          "The accountable contributor confirms the documented scope and decision.",
        disposition: "Answered",
      },
      demo,
    );
  await executeProjectAction(id, "GENERATE_PRD", {}, demo);
  return executeProjectAction(id, "RUN_REVIEW", {}, demo);
}

async function recordHumanDecisions(
  project: CanonicalProject,
): Promise<CanonicalProject> {
  let current = project;
  for (const finding of project.reviewFindings.filter(
    (item) => item.status === "Open" && item.humanJudgmentRequired,
  ))
    current = await executeProjectAction(
      project.metadata.projectId,
      "OVERRIDE_BLOCKER",
      {
        findingId: finding.findingId,
        rationale:
          "The named reviewer explicitly accepts this documented regression-fixture decision.",
        actorId: "quality-handoff-reviewer",
        actorDisplayName: "Quality handoff reviewer",
      },
      demo,
    );
  return current;
}

async function expectHumanApprovalStillRequired(project: CanonicalProject) {
  expect(project.prd?.approval).toBeNull();
  expect(
    project.approvals.some((approval) => approval.artifactType === "PRD"),
  ).toBe(false);
  expect(projectWorkspace(project).exportDecision.allowed).toBe(false);
  const response = await downloadExport(
    new Request("http://localhost/api/projects/project/exports/analysis-docx"),
    {
      params: Promise.resolve({
        projectId: project.metadata.projectId,
        kind: "analysis-docx",
      }),
    },
  );
  expect(response.status).toBe(403);
  expect(response.headers.get("x-correlation-id")).toBeTruthy();
}

function forbidModelCalls() {
  const provider = new MockModelProvider(() => {
    throw new Error("The quality handoff must not call a model.");
  });
  return { provider, generate: vi.spyOn(provider, "generate") };
}

describe.sequential("persisted quality handoffs", () => {
  afterAll(async () => {
    for (const id of ids) await deleteProject(id);
    await prisma.$disconnect();
  });

  it.each([true, false])(
    "continues a settled revision without repeating quality or approving (demo=%s)",
    async (demoMode) => {
      let project = await reviewedProject();
      const id = project.metadata.projectId;
      project = await executeProjectAction(id, "APPLY_REVISION", {}, demo);
      project = await recordHumanDecisions(project);
      // Reproduce a saved legacy project whose last finding was recorded but
      // whose workflow still points at the revision stage.
      project.workflowRuns.at(-1)!.state = "REVISION_REQUIRED";
      await persistProjectSnapshot(project);
      const before = await getProject(id);
      expect(projectWorkspace(before).quality.status).toBe("reviewed");
      expect(
        nextWorkflowAction(before, projectWorkspace(before)),
      ).toMatchObject({
        action: "request-human-review",
      });
      const { provider, generate } = forbidModelCalls();
      const correlationId = `corr-settled-quality-${demoMode}`;
      const after = await executeProjectAction(
        id,
        "REQUEST_HUMAN_REVIEW",
        {},
        { demoMode, modelProvider: provider, correlationId },
      );
      expect(after.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
      expect(after.prd).toEqual(before.prd);
      expect(after.prdVersions).toEqual(before.prdVersions);
      expect(after.qualityReport).toEqual(before.qualityReport);
      expect(after.modelUsage).toEqual(before.modelUsage);
      expect(after.approvals).toEqual(before.approvals);
      expect(after.auditEvents.slice(before.auditEvents.length)).toEqual([
        expect.objectContaining({
          previousState: "REVISION_REQUIRED",
          newState: "HUMAN_REVIEW",
          actorType: "System",
          correlationId,
        }),
        expect.objectContaining({
          correlationId,
          decision: expect.objectContaining({ kind: "workflow-operation" }),
        }),
      ]);
      expect(nextWorkflowAction(after, projectWorkspace(after))).toMatchObject({
        kind: "navigate",
        id: "review-approval",
      });
      expect(generate).not.toHaveBeenCalled();
      const persisted = await prisma.project.findUniqueOrThrow({
        where: { id },
        select: { snapshot: true },
      });
      expect(
        (persisted.snapshot as unknown as CanonicalProject).qualityReport,
      ).toEqual(before.qualityReport);
      // getProject derives display metrics for an unapproved document. Compare
      // that same read projection across export to check for writes.
      const beforeExport = await getProject(id);
      await expectHumanApprovalStillRequired(after);
      expect(await getProject(id)).toEqual(beforeExport);
    },
  );

  it.each([true, false])(
    "routes exhausted corrections to a recorded human decision without a model call (demo=%s)",
    async (demoMode) => {
      let project = await reviewedProject();
      const id = project.metadata.projectId;
      project = await recordHumanDecisions(project);
      project.workflowRuns.at(-1)!.revisionCount = 2;
      await persistProjectSnapshot(project);
      const before = await getProject(id);
      expect(
        nextWorkflowAction(before, projectWorkspace(before)),
      ).toMatchObject({
        id: "route-human-review",
        action: "revise-prd",
      });
      const { provider, generate } = forbidModelCalls();
      const correlationId = `corr-exhausted-quality-${demoMode}`;
      const after = await executeProjectAction(
        id,
        "APPLY_REVISION",
        { findingIds: ["finding-weak-ac"] },
        { demoMode, modelProvider: provider, correlationId },
      );
      expect(after.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
      expect(after.prd).toEqual(before.prd);
      expect(after.prdVersions).toEqual(before.prdVersions);
      expect(after.modelUsage).toEqual(before.modelUsage);
      expect(after.approvals).toEqual(before.approvals);
      expect(after.auditEvents.slice(before.auditEvents.length)).toEqual([
        expect.objectContaining({
          previousState: "REVISION_REQUIRED",
          newState: "HUMAN_REVIEW",
          actorType: "System",
          correlationId,
        }),
        expect.objectContaining({
          correlationId,
          decision: expect.objectContaining({ kind: "workflow-operation" }),
        }),
      ]);
      expect(nextWorkflowAction(after, projectWorkspace(after))).toMatchObject({
        id: "review-human-finding",
        target: { kind: "finding", id: "finding-weak-ac" },
      });
      const decided = await executeProjectAction(
        id,
        "OVERRIDE_BLOCKER",
        {
          findingId: "finding-weak-ac",
          rationale:
            "The named reviewer accepts the documented criterion for this regression fixture after inspecting the unresolved finding.",
          actorId: "quality-handoff-reviewer",
          actorDisplayName: "Quality handoff reviewer",
        },
        { demoMode, modelProvider: provider },
      );
      expect(
        nextWorkflowAction(decided, projectWorkspace(decided)),
      ).toMatchObject({
        kind: "navigate",
        id: "review-approval",
      });
      expect(generate).not.toHaveBeenCalled();
      await expectHumanApprovalStillRequired(decided);
    },
  );

  it("preserves the last fresh live review while completing the human handoff", async () => {
    let project = await reviewedProject();
    const id = project.metadata.projectId;
    project = await executeProjectAction(id, "APPLY_REVISION", {}, demo);
    project = await recordHumanDecisions(project);
    const provider = new MockModelProvider(() => ({
      findings: [],
      summary: "The isolated review found no additional model findings.",
    }));
    const generate = vi.spyOn(provider, "generate");
    project = await executeProjectAction(
      id,
      "RUN_REVIEW",
      {},
      { demoMode: false, modelProvider: provider },
    );
    expect(generate).toHaveBeenCalledTimes(1);
    expect(projectWorkspace(project).quality.status).toBe("reviewed");
    project.workflowRuns.at(-1)!.state = "FINAL_VALIDATION";
    await persistProjectSnapshot(project);
    const before = await getProject(id);
    generate.mockImplementation(async () => {
      throw new Error("The completed review must not be repeated.");
    });
    const after = await executeProjectAction(
      id,
      "REQUEST_HUMAN_REVIEW",
      {},
      {
        demoMode: false,
        modelProvider: provider,
        correlationId: "corr-fresh-review-handoff",
      },
    );
    expect(after.qualityReport).toEqual(before.qualityReport);
    expect(after.prd).toEqual(before.prd);
    expect(after.modelUsage).toEqual(before.modelUsage);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(nextWorkflowAction(after, projectWorkspace(after))).toMatchObject({
      kind: "navigate",
      id: "review-approval",
    });
    await expectHumanApprovalStillRequired(after);
  });
});
