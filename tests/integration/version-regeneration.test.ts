import { afterAll, describe, expect, it } from "vitest";
import { POST as createProject } from "@/app/api/projects/route";
import { POST as startVersion } from "@/app/api/projects/[projectId]/versions/new/route";
import { POST as addSource } from "@/app/api/projects/[projectId]/sources/route";
import { executeProjectAction } from "@/lib/api/project-service";
import { getProject, deleteProject } from "@/lib/db/projects";
import { prisma } from "@/lib/db/client";
import { generateCanonicalExports } from "@/lib/exports";
import { validateSourceReference } from "@/lib/validation/deterministic-validator";
import { IntakeArchiveSchema } from "@/lib/schemas";

let projectId: string | undefined;
const options = { demoMode: true };
const jsonRequest = (url: string, body: unknown) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
async function generate(identifier: string) {
  let project = await executeProjectAction(
    identifier,
    "RUN_READINESS",
    {},
    options,
  );
  for (const question of project.clarificationQuestions.filter(
    (question) => question.status === "Open",
  ))
    project = await executeProjectAction(
      identifier,
      "ANSWER_CLARIFICATION",
      {
        questionId: question.questionId,
        response:
          "The accountable contributor confirms the current documented release boundaries.",
        disposition: "Answered",
      },
      options,
    );
  return executeProjectAction(identifier, "GENERATE_PRD", {}, options);
}
async function approve(identifier: string) {
  let project = await executeProjectAction(
    identifier,
    "RUN_REVIEW",
    {},
    options,
  );
  if (project.workflowRuns.at(-1)?.state === "REVISION_REQUIRED")
    project = await executeProjectAction(
      identifier,
      "APPLY_REVISION",
      {},
      options,
    );
  return executeProjectAction(
    identifier,
    "APPROVE_PRD",
    {
      version: project.prd!.version,
      confirmed: true,
      approvalRationale:
        "The named reviewer confirms this exact sourced document version.",
    },
    options,
  );
}

describe.sequential("regenerated version provenance", () => {
  afterAll(async () => {
    if (projectId) await deleteProject(projectId);
    await prisma.$disconnect();
  });
  it("retains approved documents, source and QA context, decisions and feedback across a new source/scope/language cycle", async () => {
    const created = await createProject(
      jsonRequest("http://localhost/api/projects", {
        name: "Version history pilot",
        product: "Digital onboarding",
        businessDomain: "Banking",
        businessOwner: "Business sponsor",
        productOwner: "Pilot owner",
        targetAudience: ["Applicants"],
        targetRelease: "First release",
        outputLanguage: "English",
        prdTemplateId: "brd-standard-v1",
        technologyProfileId: "generic-banking-web-application-v1",
        jiraProjectKey: null,
        jiraHierarchyPreference: "Epic > Story",
        riskClassification: "Moderate",
        notes:
          "Named BA / SME reviewer: Pilot reviewer\nDomain Quality Guide threshold: 75",
      }),
    );
    expect(created.status).toBe(201);
    projectId = (
      (await created.json()) as { data: { metadata: { projectId: string } } }
    ).data.metadata.projectId;
    await generate(projectId);
    let first = await approve(projectId);
    const oldVersion = first.prdVersions.at(-1)!;
    first = await executeProjectAction(
      projectId,
      "RECORD_FEEDBACK",
      {
        versionId: oldVersion.versionId,
        rating: "Helpful",
        comment: "The first approved release is clear.",
      },
      options,
    );
    const oldSnapshot = JSON.stringify(first.prd);
    const versions = structuredClone(first.prdVersions);
    const approvals = structuredClone(first.approvals);
    const sources = structuredClone(first.sources);
    const feedback = structuredClone(first.draftFeedback);
    const usage = structuredClone(first.modelUsage);
    const context = { params: Promise.resolve({ projectId }) };
    const reopened = await startVersion(
      jsonRequest(`http://localhost/api/projects/${projectId}/versions/new`, {
        reason:
          "A second release needs an additional source and changed scope.",
        scopeNotes:
          "Limit the next release to the supported digital channels with explicit branch exclusions.",
        outputLanguage: "Spanish",
        targetRelease: "Second release",
        targetAudience: ["Digital applicants"],
        name: "Version history second release",
      }),
      context,
    );
    expect(reopened.status).toBe(200);
    const intake = await getProject(projectId);
    expect(intake.prd).toBeNull();
    expect(intake.qualityReport).toBeNull();
    expect(intake.prdVersions).toEqual(versions);
    expect(intake.approvals).toEqual(approvals);
    expect(intake.draftFeedback).toEqual(feedback);
    expect(intake.modelUsage).toEqual(usage);
    expect(intake.sources).toEqual(sources);
    expect(intake.workflowRuns).toHaveLength(2);
    expect(intake.metadata.outputLanguage).toBe("Spanish");
    expect(intake.metadata.scopeNotes).toContain("branch exclusions");
    expect(intake.metadata.notes).toContain(
      "Named BA / SME reviewer: Pilot reviewer",
    );
    const archive = IntakeArchiveSchema.parse(intake.intakeArchives[0]);
    expect(archive.versionId).toBe(oldVersion.versionId);
    expect(archive.metadata.outputLanguage).toBe("English");
    expect(archive.sources).toEqual(sources);
    expect(archive.qualityReport).toEqual(first.qualityReport);
    expect(JSON.stringify(intake.prdVersions.at(-1)!.snapshot)).toBe(
      oldSnapshot,
    );
    expect(intake.auditEvents.at(-1)?.reason).not.toContain(
      "branch exclusions",
    );
    const uploaded = await addSource(
      jsonRequest(`http://localhost/api/projects/${projectId}/sources`, {
        name: "second-release-scope.md",
        content:
          "The second release keeps branch-assisted handoff out of scope and confirms the digital pilot boundaries.",
        sourceType: "Business input",
        authority: "Authoritative",
      }),
      context,
    );
    expect(uploaded.status).toBe(201);
    const next = await generate(projectId);
    expect(next.prd!.version).toBe("1.1");
    expect(next.prd!.language).toBe("Spanish");
    expect(next.prd!.status).toBe("Draft");
    expect(next.prd!.approval).toBeNull();
    expect(next.prdVersions.at(-1)!.previousVersionId).toBe(
      oldVersion.versionId,
    );
    expect(next.prdVersions.slice(0, versions.length)).toEqual(versions);
    expect(next.sources).toHaveLength(sources.length + 1);
    expect(next.intakeArchives[0]!.sources).toEqual(sources);
    for (const reference of oldVersion.snapshot.requirements.flatMap(
      (requirement) => requirement.sourceReferences,
    ))
      expect(validateSourceReference(next, reference)).toEqual([]);
    await expect(
      generateCanonicalExports(next, new Date().toISOString()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const retainedApproval = await prisma.approval.findUniqueOrThrow({
      where: {
        id: approvals.find((approval) => approval.artifactType === "PRD")!
          .approvalId,
      },
    });
    expect(retainedApproval.artifactVersionId).toBe(oldVersion.versionId);
    const freshVersion = next.prdVersions.at(-1)!;
    const reviewed = await executeProjectAction(
      projectId,
      "RECORD_FEEDBACK",
      {
        versionId: freshVersion.versionId,
        rating: "Needs improvement",
        comment: "Confirm the new release wording.",
      },
      options,
    );
    expect(
      reviewed.draftFeedback.filter(
        (entry) => entry.versionId === oldVersion.versionId,
      ),
    ).toEqual(feedback);
    const secondApproval = await approve(projectId);
    expect(secondApproval.prd!.version).toBe("1.2-approved");
    expect(secondApproval.prd!.approval!.approvalId).not.toBe(
      first.prd!.approval!.approvalId,
    );
    expect(secondApproval.prdVersions.slice(0, versions.length)).toEqual(
      versions,
    );
    expect(secondApproval.approvals.slice(0, approvals.length)).toEqual(
      approvals,
    );
    expect(
      (await generateCanonicalExports(secondApproval, new Date().toISOString()))
        .length,
    ).toBeGreaterThan(0);
  }, 30_000);
});
