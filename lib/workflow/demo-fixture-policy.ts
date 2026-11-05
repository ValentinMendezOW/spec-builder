import { randomUUID } from "node:crypto";
import type { CanonicalProject } from "@/lib/schemas";

/** A project flag or prepared example never grants access to server demo shortcuts. */
export function assertDemoFixtureEnabled(
  demoFixture: boolean | undefined,
): void {
  if (demoFixture && process.env.DEMO_MODE !== "true")
    throw Object.assign(
      new Error("Demo example shortcuts require DEMO_MODE=true on the server."),
      { code: "FORBIDDEN" },
    );
}

export function recordDemoFixturePreview(
  project: CanonicalProject,
  questionIds: string[],
  correlationId: string,
): void {
  const timestamp = new Date(
    Math.max(Date.now(), Date.parse(project.metadata.updatedAt) + 1),
  ).toISOString();
  project.auditEvents.push({
    eventId: `audit-demo-fixture-${randomUUID()}`,
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)!.runId,
    previousState: null,
    newState: null,
    timestamp,
    actorType: "System",
    actorId: "demo-fixture-preview",
    reason:
      "Loaded curated demo example proposals for human review; no answers or approvals were recorded.",
    relatedArtifactVersion: null,
    modelCallId: null,
    correlationId,
    metadata: {
      demoFixture: true,
      questionIds: questionIds.join(","),
      proposalCount: questionIds.length,
    },
  });
  project.metadata.updatedAt = timestamp;
}
