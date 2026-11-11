import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import { prisma } from "@/lib/db/client";
import {
  deleteProject,
  getDecisionSnapshot,
  getProject,
  persistProjectSnapshot,
} from "@/lib/db/projects";
import {
  recordProjectDecision,
  type ProjectDecisionInput,
} from "@/lib/workflow/decision-trace";

const projects: string[] = [];
function fixture() {
  const project = createDemoStarterProject();
  const id = `trace-${randomUUID()}`;
  project.metadata.projectId = id;
  project.sources = [];
  project.promptVersions = [];
  project.auditEvents = [];
  project.workflowRuns = [
    {
      ...project.workflowRuns[0]!,
      runId: `run-${id}`,
      projectId: id,
      transitions: [],
    },
  ];
  projects.push(id);
  return project;
}
const input: ProjectDecisionInput = {
  kind: "scope-change",
  summary: "Scope updated.",
  rationale: "The owner recorded the launch scope.",
  correlationId: "scope-request-1",
  actor: {
    actorType: "Human",
    actorId: "person-ana",
    actorDisplayName: "Ana López",
    actorRole: "App Owner",
    identityKind: "local-declared",
  },
  items: [{ kind: "project", id: "scope" }],
};

afterAll(async () => {
  for (const id of projects) await deleteProject(id).catch(() => undefined);
  await prisma.$disconnect();
});

describe.sequential("atomic decision persistence", () => {
  it("stores project, attribution, audit and readable before/after snapshots together; retries preserve subsequent edits", async () => {
    const original = fixture();
    await persistProjectSnapshot(original);
    const candidate = structuredClone(original);
    candidate.metadata.name = "First scope";
    const first = recordProjectDecision(original, candidate, input);
    await persistProjectSnapshot(first, undefined, { before: original });
    const event = first.auditEvents.at(-1)!;
    const stored = await prisma.auditEvent.findUniqueOrThrow({
      where: { id: event.eventId },
    });
    expect(stored).toMatchObject({
      eventType: "DECISION",
      actorDisplayName: "Ana López",
      actorRole: "App Owner",
      identityKind: "local-declared",
      requestKey: event.eventId,
    });
    expect(
      (
        await getDecisionSnapshot(
          original.metadata.projectId,
          event.decision!.beforeSnapshot.snapshotId,
        )
      ).metadata.name,
    ).toBe(original.metadata.name);
    expect(
      (
        await getDecisionSnapshot(
          original.metadata.projectId,
          event.decision!.afterSnapshot.snapshotId,
        )
      ).metadata.name,
    ).toBe("First scope");
    await expect(
      getDecisionSnapshot(
        "another-project",
        event.decision!.afterSnapshot.snapshotId,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const secondCandidate = structuredClone(first);
    secondCandidate.metadata.name = "Second scope";
    const second = recordProjectDecision(first, secondCandidate, {
      ...input,
      correlationId: "scope-request-2",
    });
    await persistProjectSnapshot(second, undefined, { before: first });
    expect(
      await persistProjectSnapshot(first, undefined, { before: original }),
    ).toEqual(second);
    expect((await getProject(original.metadata.projectId)).metadata.name).toBe(
      "Second scope",
    );
    expect(
      await prisma.auditEvent.count({
        where: {
          projectId: original.metadata.projectId,
          eventType: "DECISION",
        },
      }),
    ).toBe(2);
    expect(
      await prisma.artifactVersion.count({
        where: {
          projectId: original.metadata.projectId,
          artifactType: "PROJECT_SNAPSHOT",
        },
      }),
    ).toBe(3);
  });

  it("rolls back the entire write when snapshot validation fails", async () => {
    const original = fixture();
    await persistProjectSnapshot(original);
    const candidate = structuredClone(original);
    candidate.metadata.name = "Must not persist";
    const next = recordProjectDecision(original, candidate, input);
    next.auditEvents.at(-1)!.decision!.afterSnapshot.sha256 = "a".repeat(64);
    await expect(
      persistProjectSnapshot(next, undefined, { before: original }),
    ).rejects.toThrow(/recorded hash/);
    expect(await getProject(original.metadata.projectId)).toEqual(original);
    expect(
      await prisma.auditEvent.count({
        where: { projectId: original.metadata.projectId },
      }),
    ).toBe(0);
    expect(
      await prisma.artifactVersion.count({
        where: { projectId: original.metadata.projectId },
      }),
    ).toBe(0);
  });

  it("rejects stale changes and edits to historical decisions", async () => {
    const original = fixture();
    await persistProjectSnapshot(original);
    const first = recordProjectDecision(original, original, input);
    await persistProjectSnapshot(first, undefined, { before: original });
    const stale = recordProjectDecision(original, original, {
      ...input,
      correlationId: "stale-scope",
    });
    await expect(
      persistProjectSnapshot(stale, undefined, { before: original }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const altered = recordProjectDecision(first, first, {
      ...input,
      correlationId: "another-scope",
    });
    altered.auditEvents[0]!.actorDisplayName = "Someone else";
    await expect(
      persistProjectSnapshot(altered, undefined, { before: first }),
    ).rejects.toThrow(/immutable/);
    expect(await getProject(original.metadata.projectId)).toEqual(first);
  });
});
