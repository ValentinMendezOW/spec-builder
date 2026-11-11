import { afterAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/projects/examples/brd/route";
import { POST as projectAction } from "@/app/api/projects/[projectId]/actions/route";
import { GET as downloadExport } from "@/app/api/projects/[projectId]/exports/[kind]/route";
import { executeProjectAction, publicProject } from "@/lib/api/project-service";
import { deleteProject, getProject } from "@/lib/db/projects";
import type { CanonicalProject } from "@/lib/schemas";
import type { ModelProvider } from "@/lib/ai/provider";
import { prisma } from "@/lib/db/client";
import { suggestClarificationBatch } from "@/lib/ai/clarification-batch";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";
import { configuredBrdReviewer } from "@/lib/workflow/approval-policy";
import { demoIntakeAnswer } from "@/tests/e2e/demo-intake";
import { createDemoProject } from "@/fixtures/demo-project";

describe.sequential("prepared BRD workspace API", () => {
  const ids: string[] = [];
  afterAll(async () => {
    for (const id of ids) await deleteProject(id);
  });
  async function create(language: "en" | "es") {
    const response = await POST(
      new Request("http://localhost/api/projects/examples/brd", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language }),
      }),
    );
    expect(response.status).toBe(201);
    const project = (await response.json()).data as CanonicalProject;
    ids.push(project.metadata.projectId);
    return getProject(project.metadata.projectId);
  }
  it.each(["en", "es"] as const)(
    "regenerates, reviews, revises and explicitly approves a source-backed %s prepared example through the public routes",
    async (language) => {
      const original = await create(language);
      const originalDocument = structuredClone(original.prd);
      const projectId = original.metadata.projectId;
      const genericRequirement = structuredClone(
        createDemoProject().prd!.requirements.find(
          (requirement) => requirement.requirementId === "REQ-FUN-004",
        ),
      );
      expect(genericRequirement!.sourceReferences).toEqual([]);
      let requestSequence = 0;
      let lastCorrelation = "";
      const requestAction = (
        action: string,
        payload: Record<string, unknown> = {},
      ) => {
        lastCorrelation = `prepared-${language}-${action}-${++requestSequence}`;
        return projectAction(
          new Request(`http://localhost/api/projects/${projectId}/actions`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-correlation-id": lastCorrelation,
            },
            body: JSON.stringify({ action, payload }),
          }),
          { params: Promise.resolve({ projectId }) },
        );
      };
      const act = async (
        action: string,
        payload: Record<string, unknown> = {},
      ) => {
        const response = await requestAction(action, payload);
        const body = await response.json();
        expect(response.status, body.error?.message).toBe(200);
        expect(response.headers.get("x-correlation-id")).toBeTruthy();
        return getProject(projectId);
      };
      let project = await act("START_NEW_VERSION", {
        reason: "Rehearse the full reviewed Analysis Document export",
        outputLanguage: original.metadata.outputLanguage,
        actorDisplayName: "Export regression reviewer",
      });
      project = await act("RUN_READINESS");
      for (const question of project.clarificationQuestions.filter((entry) =>
        ["Open", "Deferred"].includes(entry.status),
      )) {
        project = await act("ANSWER_CLARIFICATION", {
          questionId: question.questionId,
          disposition: "Answered",
          response: demoIntakeAnswer(question),
          actorDisplayName: "Export regression reviewer",
        });
      }
      project = await act("GENERATE_PRD");
      const generatedVersion = project.prd!.version;
      expect(project.prd!.approval).toBeNull();
      expect(project.approvals).toEqual([]);
      expect(project.prdVersions[0]!.snapshot).toEqual(originalDocument);
      const operations = project.prd!.requirements.find(
        (requirement) => requirement.requirementId === "REQ-FUN-004",
      )!;
      expect(operations.sourceReferences).toHaveLength(2);
      expect(operations.inference).toBe(false);
      expect(operations.requirementStatement).toContain("Mesa Operativa PyME");
      expect(
        project.prd!.openQuestions.find(
          (question) => question.openQuestionId === "oq-notification",
        ),
      ).toMatchObject({
        status: "Open",
        answer: null,
        affectedRequirementIds: [],
      });
      for (const requirement of project.prd!.requirements) {
        expect(requirement.sourceReferences.length).toBeGreaterThan(0);
        for (const reference of requirement.sourceReferences) {
          const source = project.sources.find(
            (entry) => entry.documentId === reference.documentId,
          )!;
          expect(source.included).toBe(true);
          const chunk = source.chunks.find(
            (entry) => entry.chunkId === reference.chunkId,
          )!;
          expect(chunk.text).toContain(reference.shortEvidenceSnippet);
          expect(chunk.sectionHeading).toBe(reference.sectionHeading);
        }
      }
      const download = (kind: string) =>
        downloadExport(
          new Request(
            `http://localhost/api/projects/${projectId}/exports/${kind}`,
          ),
          { params: Promise.resolve({ projectId, kind }) },
        );
      expect((await download("analysis-docx")).status).toBe(403);
      project = await act("RUN_REVIEW");
      expect(project.workflowRuns.at(-1)!.state).toBe("REVISION_REQUIRED");
      project = await act("APPLY_REVISION");
      expect(project.workflowRuns.at(-1)!.state).toBe("HUMAN_REVIEW");
      expect(project.prd!.version).not.toBe(generatedVersion);
      expect(project.prd!.approval).toBeNull();
      expect((await download("analysis-pdf")).status).toBe(403);
      const approval = {
        version: project.prd!.version,
        confirmed: true,
        actorId: "export-regression-reviewer",
        actorDisplayName:
          configuredBrdReviewer(project) ?? "Export regression reviewer",
        approvalRationale:
          "I reviewed this synthetic document and explicitly approve this exact version.",
      };
      expect(
        (await requestAction("APPROVE_PRD", { ...approval, confirmed: false }))
          .status,
      ).toBe(422);
      expect(
        (
          await requestAction("APPROVE_PRD", {
            ...approval,
            version: generatedVersion,
          })
        ).status,
      ).toBe(409);
      project = await act("APPROVE_PRD", approval);
      expect(project.prd!.status).toBe("Approved");
      expect(project.prd!.approval!.actorType).toBe("Human");
      expect(project.prd!.approval!.rationale).toBe(approval.approvalRationale);
      expect(
        project.auditEvents.some(
          (event) => event.correlationId === lastCorrelation,
        ),
      ).toBe(true);
      expect(project.modelUsage).toEqual([]);
      for (const [kind, signature] of [
        ["analysis-docx", "PK"],
        ["analysis-pdf", "%PDF-"],
      ]) {
        const response = await download(kind!);
        expect(response.status).toBe(200);
        expect(
          Buffer.from(await response.arrayBuffer())
            .subarray(0, signature!.length)
            .toString(),
        ).toBe(signature);
      }
      expect(await getProject(projectId)).toEqual(project);
      expect(
        createDemoProject().prd!.requirements.find(
          (requirement) => requirement.requirementId === "REQ-FUN-004",
        ),
      ).toEqual(genericRequirement);
    },
  );
  it("rejects unknown fields, invalid languages and cross-origin creation", async () => {
    for (const body of [
      { language: "fr" },
      { language: "es", approved: true },
    ]) {
      const response = await POST(
        new Request("http://localhost/api/projects/examples/brd", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      expect(response.status).toBe(422);
    }
    const denied = await POST(
      new Request("http://localhost/api/projects/examples/brd", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://elsewhere.test",
        },
        body: JSON.stringify({ language: "en" }),
      }),
    );
    expect(denied.status).toBe(403);
  });
  it("persists independent examples and edits only the chosen workspace", async () => {
    const first = await create("en");
    const second = await create("es");
    const before = await getProject(second.metadata.projectId);
    const section = first.prd!.sections[0]!;
    await executeProjectAction(first.metadata.projectId, "SAVE_PRD", {
      sectionId: section.sectionId,
      content: section.content + " Saved edit.",
      changeReason: "Review this example",
      actorDisplayName: "Reviewer",
    });
    const saved = await getProject(first.metadata.projectId);
    expect(saved.prd!.sections[0]!.content).toContain("Saved edit.");
    expect(await getProject(second.metadata.projectId)).toEqual(before);
    expect(
      saved.sources
        .map((source) => source.documentId)
        .some((id) =>
          second.sources.some((source) => source.documentId === id),
        ),
    ).toBe(false);
  });
  it("keeps model review offline even when the deployment is live", async () => {
    const sample = await create("en");
    const previousMode = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "false";
    let calls = 0;
    const provider: ModelProvider = {
      name: "Forbidden test provider",
      generate: async () => {
        calls++;
        throw new Error("Must not call provider");
      },
    };
    try {
      expect(publicProject(sample).metadata.demoMode).toBe(true);
      const reviewed = await executeProjectAction(
        sample.metadata.projectId,
        "RUN_REVIEW",
        {},
        { demoMode: false, modelProvider: provider },
      );
      expect(calls).toBe(0);
      expect(reviewed.metadata.demoMode).toBe(true);
      expect(reviewed.approvals).toEqual([]);
    } finally {
      process.env.DEMO_MODE = previousMode;
    }
  });
  it("resets only the selected example and preserves another workspace and its artifacts", async () => {
    const first = await create("es");
    const second = await create("en");
    const secondBefore = await getProject(second.metadata.projectId);
    const secondArtifacts = await prisma.artifactVersion.findMany({
      where: { projectId: second.metadata.projectId },
      orderBy: { id: "asc" },
    });
    const demoBefore = await getProject("demo");
    const demoArtifacts = await prisma.artifactVersion.findMany({
      where: { projectId: demoBefore.metadata.projectId },
      orderBy: { id: "asc" },
    });
    const previousMode = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "true";
    try {
      const reset = await executeProjectAction(
        first.metadata.projectId,
        "RESET_DEMO",
        {},
        { correlationId: "isolated-demo-reset" },
      );
      expect(reset.metadata.projectId).toBe(first.metadata.projectId);
      expect(reset.metadata.outputLanguage).toBe("Spanish");
      expect(reset.prd).toBeNull();
      expect(reset.approvals).toEqual([]);
      expect(reset.auditEvents.at(-1)).toMatchObject({
        correlationId: "isolated-demo-reset",
        metadata: { demoFixture: true },
      });
      expect(
        reset.sources.every(
          (source) =>
            source.projectId === first.metadata.projectId &&
            !demoBefore.sources.some(
              (other) => other.documentId === source.documentId,
            ),
        ),
      ).toBe(true);
      expect(
        await prisma.artifactVersion.count({
          where: { projectId: first.metadata.projectId },
        }),
      ).toBe(0);
      expect(await getProject(second.metadata.projectId)).toEqual(secondBefore);
      expect(
        await prisma.artifactVersion.findMany({
          where: { projectId: second.metadata.projectId },
          orderBy: { id: "asc" },
        }),
      ).toEqual(secondArtifacts);
      expect(await getProject("demo")).toEqual(demoBefore);
      expect(
        await prisma.artifactVersion.findMany({
          where: { projectId: demoBefore.metadata.projectId },
          orderBy: { id: "asc" },
        }),
      ).toEqual(demoArtifacts);
      const analyzed = await executeProjectAction(
        first.metadata.projectId,
        "RUN_READINESS",
      );
      const preview = await suggestClarificationBatch(analyzed, {
        demoFixture: true,
        outputLanguage: "Spanish",
        questionIds: analyzed.clarificationQuestions.map(
          (question) => question.questionId,
        ),
      });
      expect(preview.suggestions).toHaveLength(10);
      expect(
        preview.suggestions.every(
          (suggestion) =>
            suggestion.sourceReferences.length &&
            suggestion.sourceReferences.every((reference) =>
              isExactReadinessReference(analyzed, reference),
            ),
        ),
      ).toBe(true);
      expect(analyzed.approvals).toEqual([]);
    } finally {
      if (previousMode === undefined) delete process.env.DEMO_MODE;
      else process.env.DEMO_MODE = previousMode;
    }
  });
});
