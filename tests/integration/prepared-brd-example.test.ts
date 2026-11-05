import { afterAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/projects/examples/brd/route";
import { executeProjectAction, publicProject } from "@/lib/api/project-service";
import { deleteProject, getProject } from "@/lib/db/projects";
import type { CanonicalProject } from "@/lib/schemas";
import type { ModelProvider } from "@/lib/ai/provider";
import { prisma } from "@/lib/db/client";
import { suggestClarificationBatch } from "@/lib/ai/clarification-batch";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";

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
