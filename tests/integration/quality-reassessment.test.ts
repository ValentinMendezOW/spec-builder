import { afterAll, describe, expect, it, vi } from "vitest";
import { POST as createProject } from "@/app/api/projects/route";
import { MockModelProvider } from "@/lib/ai";
import { executeProjectAction } from "@/lib/api/project-service";
import { prisma } from "@/lib/db/client";
import {
  deleteProject,
  getProject,
  persistProjectSnapshot,
} from "@/lib/db/projects";
import { projectWorkspace } from "@/lib/ux/workspace";
import type { CanonicalProject, WorkflowState } from "@/lib/schemas";

const options = { demoMode: true };
const projectIds: string[] = [];

async function generatedProject(): Promise<CanonicalProject> {
  const created = await createProject(
    new Request("http://localhost/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Quality reassessment regression",
        product: "Digital onboarding",
        businessDomain: "Business accounts",
        businessOwner: "Business sponsor",
        productOwner: "Product owner",
        targetAudience: ["Applicants"],
        notes: "Named BA / SME reviewer: Quality regression reviewer",
      }),
    }),
  );
  expect(created.status).toBe(201);
  const id = ((await created.json()).data as CanonicalProject).metadata
    .projectId;
  projectIds.push(id);
  const analyzed = await executeProjectAction(id, "RUN_READINESS", {}, options);
  for (const question of analyzed.clarificationQuestions.filter(
    (entry) => entry.status === "Open",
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
      options,
    );
  return executeProjectAction(id, "GENERATE_PRD", {}, options);
}

describe.sequential("quality reassessment of saved drafts", () => {
  afterAll(async () => {
    for (const projectId of projectIds) await deleteProject(projectId);
    await prisma.$disconnect();
  });

  it("reassesses an actual saved edit through auditable existing transitions without changing the document or prior versions", async () => {
    let project = await generatedProject();
    const id = project.metadata.projectId;
    project = await executeProjectAction(id, "RUN_REVIEW", {}, options);
    if (project.workflowRuns.at(-1)?.state === "REVISION_REQUIRED")
      project = await executeProjectAction(id, "APPLY_REVISION", {}, options);
    expect(project.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    const requirement = project.prd!.requirements[0]!;
    const oldVersions = structuredClone(project.prdVersions);
    const edited = await executeProjectAction(
      id,
      "SAVE_PRD",
      {
        requirementId: requirement.requirementId,
        description: `${requirement.requirementStatement} The named business owner confirms the reviewed release boundary.`,
        changeReason:
          "Clarify the release boundary before a fresh quality assessment",
        actorId: "quality-regression-reviewer",
        actorDisplayName: "Quality regression reviewer",
      },
      options,
    );
    expect(edited.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    expect(projectWorkspace(edited).quality.status).toBe("provisional");
    const before = structuredClone(edited);
    const correlationId = "corr-quality-reassessment-regression";
    const reviewed = await executeProjectAction(
      id,
      "RUN_REVIEW",
      {},
      { ...options, correlationId },
    );
    expect(projectWorkspace(reviewed).quality.status).toBe("reviewed");
    expect(projectWorkspace(reviewed).quality.assessedVersion).toBe(
      edited.prd!.version,
    );
    expect(reviewed.prd).toEqual(before.prd);
    expect(reviewed.prdVersions).toEqual(before.prdVersions);
    expect(reviewed.prdVersions.slice(0, oldVersions.length)).toEqual(
      oldVersions,
    );
    expect(reviewed.sources).toEqual(before.sources);
    expect(reviewed.clarificationAnswers).toEqual(before.clarificationAnswers);
    expect(reviewed.approvals).toEqual(before.approvals);
    const events = reviewed.auditEvents.slice(before.auditEvents.length);
    expect(events.slice(0, 3).map((event) => event.newState)).toEqual([
      "GENERATED",
      "DETERMINISTIC_VALIDATION",
      "MODEL_REVIEW",
    ]);
    expect(events[0]).toMatchObject({
      previousState: "HUMAN_REVIEW",
      actorType: "System",
      actorId: "specbuilder-quality-review",
      correlationId,
      relatedArtifactVersion: edited.prd!.version,
    });
  });

  it.each(["REVISION_REQUIRED", "FINAL_VALIDATION", "BLOCKED"] as const)(
    "uses the existing %s → GENERATED path for an unapproved draft",
    async (state) => {
      const project = await generatedProject();
      project.workflowRuns.at(-1)!.state = state;
      const id = project.metadata.projectId;
      await persistProjectSnapshot(project);
      const reviewed = await executeProjectAction(
        id,
        "RUN_REVIEW",
        {},
        options,
      );
      expect(
        reviewed.auditEvents.some(
          (event) =>
            event.previousState === state &&
            event.newState === "GENERATED" &&
            event.actorType === "System",
        ),
      ).toBe(true);
      expect(projectWorkspace(reviewed).quality.status).toBe("reviewed");
      expect(reviewed.approvals).toEqual([]);
      expect(projectWorkspace(reviewed).exportDecision.allowed).toBe(false);
    },
  );

  it("rejects approved, missing-document, and in-progress live requests before any provider call or persistence", async () => {
    const base = await generatedProject();
    const id = base.metadata.projectId;
    const provider = new MockModelProvider();
    const generate = vi.spyOn(provider, "generate");
    const invalidStates: WorkflowState[] = [
      "DRAFT_INTAKE",
      "SOURCES_INGESTED",
      "READY_TO_GENERATE",
      "GENERATING",
      "MODEL_REVIEW",
      "REVISING",
      "APPROVED",
      "EXPORTED",
      "JIRA_DRY_RUN",
      "JIRA_PUBLISHED",
      "FAILED",
    ];
    for (const state of invalidStates) {
      const candidate = structuredClone(base);
      candidate.workflowRuns.at(-1)!.state = state;
      await persistProjectSnapshot(candidate);
      const before = await getProject(id);
      await expect(
        executeProjectAction(
          id,
          "RUN_REVIEW",
          {},
          { demoMode: false, modelProvider: provider },
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect(await getProject(id)).toEqual(before);
    }
    for (const state of ["GENERATED", "DETERMINISTIC_VALIDATION"] as const) {
      const candidate = structuredClone(base);
      candidate.workflowRuns.at(-1)!.state = state;
      candidate.prd = null;
      await persistProjectSnapshot(candidate);
      const before = await getProject(id);
      await expect(
        executeProjectAction(
          id,
          "RUN_REVIEW",
          {},
          { demoMode: false, modelProvider: provider },
        ),
      ).rejects.toThrow("Generate a document");
      expect(await getProject(id)).toEqual(before);
    }
    const approved = structuredClone(base);
    approved.prd!.status = "Approved";
    approved.workflowRuns.at(-1)!.state = "HUMAN_REVIEW";
    await persistProjectSnapshot(approved);
    const before = await getProject(id);
    await expect(
      executeProjectAction(
        id,
        "RUN_REVIEW",
        {},
        { demoMode: false, modelProvider: provider },
      ),
    ).rejects.toThrow("Approved documents are locked");
    expect(await getProject(id)).toEqual(before);
    expect(generate).not.toHaveBeenCalled();
  });

  it("makes exactly one bounded provider call for a valid live reassessment", async () => {
    const project = await generatedProject();
    project.workflowRuns.at(-1)!.state = "HUMAN_REVIEW";
    await persistProjectSnapshot(project);
    const provider = new MockModelProvider(() => ({
      findings: [],
      summary: "The isolated mock review found no additional model findings.",
    }));
    const generate = vi.spyOn(provider, "generate");
    const reviewed = await executeProjectAction(
      project.metadata.projectId,
      "RUN_REVIEW",
      {},
      { demoMode: false, modelProvider: provider },
    );
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0]?.[0].workflowStep).toBe("review");
    expect(reviewed.prd).toEqual(project.prd);
    expect(reviewed.prdVersions).toEqual(project.prdVersions);
    expect(reviewed.approvals).toEqual([]);
    const reviewEvent = reviewed.auditEvents.findLast(
      (event) => event.newState === "MODEL_REVIEW",
    );
    const reviewedVersion = reviewed.prdVersions.findLast(
      (version) => version.version === reviewed.prd!.version,
    )!;
    // A real-clock decision entry can follow future-dated demo events in the
    // journal. The actual review must still be dated after its saved version.
    expect(Date.parse(reviewEvent!.timestamp)).toBeGreaterThanOrEqual(
      Date.parse(reviewedVersion.timestamp),
    );
    expect(projectWorkspace(reviewed).quality.status).toBe("reviewed");
  });

  it("preserves an actual recorded human approval and approved snapshot when re-review is refused", async () => {
    let project = await generatedProject();
    const id = project.metadata.projectId;
    project = await executeProjectAction(id, "RUN_REVIEW", {}, options);
    if (project.workflowRuns.at(-1)?.state === "REVISION_REQUIRED")
      project = await executeProjectAction(id, "APPLY_REVISION", {}, options);
    for (const finding of project.reviewFindings.filter(
      (entry) => entry.status === "Open" && entry.humanJudgmentRequired,
    ))
      project = await executeProjectAction(
        id,
        "OVERRIDE_BLOCKER",
        {
          findingId: finding.findingId,
          rationale:
            "The named reviewer explicitly accepts this documented regression-fixture decision.",
          actorId: "quality-regression-reviewer",
          actorDisplayName: "Quality regression reviewer",
        },
        options,
      );
    const approved = await executeProjectAction(
      id,
      "APPROVE_PRD",
      {
        version: project.prd!.version,
        confirmed: true,
        actorId: "quality-regression-reviewer",
        actorDisplayName: "Quality regression reviewer",
      },
      options,
    );
    expect(approved.prd?.approval?.actorType).toBe("Human");
    expect(projectWorkspace(approved).exportDecision.allowed).toBe(true);
    const before = await getProject(id);
    const provider = new MockModelProvider();
    const generate = vi.spyOn(provider, "generate");
    await expect(
      executeProjectAction(
        id,
        "RUN_REVIEW",
        {},
        { demoMode: false, modelProvider: provider },
      ),
    ).rejects.toThrow("Approved documents are locked");
    expect(await getProject(id)).toEqual(before);
    expect(generate).not.toHaveBeenCalled();
  });
});
