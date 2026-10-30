import { afterAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/projects/examples/brd/route";
import { executeProjectAction, publicProject } from "@/lib/api/project-service";
import { deleteProject, getProject } from "@/lib/db/projects";
import type { CanonicalProject } from "@/lib/schemas";
import type { ModelProvider } from "@/lib/ai/provider";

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
    const provider: ModelProvider = { name: "Forbidden test provider",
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
});
