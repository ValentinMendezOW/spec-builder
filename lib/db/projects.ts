import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { calculateQualityReport } from "@/lib/validation";
import { prisma } from "./client";
import {
  decisionSnapshot,
  decisionSnapshotReference,
} from "@/lib/workflow/decision-trace";

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function sha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function projectSlug(project: CanonicalProject, requested?: string): string {
  if (requested) return requested;
  const base =
    project.metadata.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "project";
  return `${base}-${project.metadata.projectId.toLowerCase()}`;
}

export async function persistProjectSnapshot(
  raw: CanonicalProject,
  requestedSlug?: string,
  options: { before?: CanonicalProject } = {},
): Promise<CanonicalProject> {
  let project = CanonicalProjectSchema.parse(raw);
  const projectId = project.metadata.projectId;
  const latestRun = project.workflowRuns.at(-1);
  const state = latestRun?.state ?? "DRAFT_INTAKE";

  await prisma.$transaction(async (tx) => {
    const existing = await tx.project.findUnique({ where: { id: projectId } });
    const saved = existing
      ? CanonicalProjectSchema.parse(existing.snapshot)
      : null;
    const savedEvents = new Map(
      saved?.auditEvents.map((event) => [event.eventId, event]) ?? [],
    );
    const freshDecisions = project.auditEvents.filter(
      (event) => event.decision && !savedEvents.has(event.eventId),
    );
    if (options.before || freshDecisions.length) {
      // Retry of an already committed request returns the latest project rather
      // than overwriting subsequent edits with the retried response snapshot.
      const submittedDecisions = project.auditEvents.filter(
        (event) => event.decision,
      );
      if (
        saved &&
        !freshDecisions.length &&
        submittedDecisions.some(
          (event) =>
            event.decision?.afterSnapshot.sha256 ===
              decisionSnapshotReference(project).sha256 &&
            savedEvents.has(event.eventId),
        )
      ) {
        project = saved;
        return;
      }
      if (saved && options.before) {
        const beforeIds = options.before.auditEvents.map(
          (event) => event.eventId,
        );
        const savedIds = saved.auditEvents.map((event) => event.eventId);
        if (
          options.before.metadata.updatedAt !== saved.metadata.updatedAt ||
          JSON.stringify(beforeIds) !== JSON.stringify(savedIds)
        )
          throw Object.assign(
            new Error(
              "This project changed while the decision was being recorded. Reload it before retrying.",
            ),
            { code: "CONFLICT" },
          );
      }
      // A new decision cannot erase or rewrite a historical event.
      for (const [eventId, prior] of savedEvents) {
        const candidate = project.auditEvents.find(
          (event) => event.eventId === eventId,
        );
        if (!candidate || JSON.stringify(candidate) !== JSON.stringify(prior))
          throw Object.assign(
            new Error("Recorded audit history is immutable."),
            { code: "CONFLICT" },
          );
      }
    }
    await tx.project.upsert({
      where: { id: projectId },
      create: {
        id: projectId,
        slug: projectSlug(project, requestedSlug),
        name: project.metadata.name,
        state,
        snapshot: asJson(project),
        isDemo: project.metadata.demoMode,
      },
      update: {
        name: project.metadata.name,
        state,
        snapshot: asJson(project),
        isDemo: project.metadata.demoMode,
      },
    });

    const before = options.before ?? saved;
    for (const event of freshDecisions) {
      if (!before)
        throw new Error("A decision requires its canonical before snapshot.");
      for (const [snapshot, reference] of [
        [before, event.decision!.beforeSnapshot],
        [project, event.decision!.afterSnapshot],
      ] as const) {
        const actual = decisionSnapshotReference(snapshot);
        if (
          actual.snapshotId !== reference.snapshotId ||
          actual.sha256 !== reference.sha256
        )
          throw new Error(
            "The decision snapshot does not match its recorded hash.",
          );
        await tx.artifactVersion.upsert({
          where: { id: reference.snapshotId },
          create: {
            id: reference.snapshotId,
            projectId,
            artifactType: "PROJECT_SNAPSHOT",
            version: reference.sha256,
            status: snapshot.prd?.status ?? "Draft",
            canonicalJson: JSON.stringify(decisionSnapshot(snapshot)),
            contentSha256: reference.sha256,
            actorType: event.actorType,
            actorId: event.actorId,
            actorDisplayName: event.actorDisplayName ?? null,
            actorRole: event.actorRole ?? null,
            identityKind: event.identityKind ?? "unknown",
            changeReason:
              "Canonical snapshot referenced by a recorded decision.",
            createdAt: new Date(event.timestamp),
          },
          update: {},
        });
      }
    }

    for (const source of project.sources) {
      await tx.sourceDocument.upsert({
        where: { id: source.documentId },
        create: {
          id: source.documentId,
          projectId,
          originalName: source.filename,
          sanitizedName: source.filename,
          mimeType: source.mimeType,
          extension: source.extension,
          sourceType: source.sourceType,
          authority: source.authority,
          checksumSha256: source.checksum,
          byteSize: source.sizeBytes,
          extractionStatus: source.extractionStatus,
          extractionWarning: source.warnings.join(" ") || null,
          shortPreview: source.preview,
          included: source.included,
        },
        update: {
          sourceType: source.sourceType,
          authority: source.authority,
          extractionStatus: source.extractionStatus,
          extractionWarning: source.warnings.join(" ") || null,
          shortPreview: source.preview,
          included: source.included,
        },
      });
      for (const chunk of source.chunks) {
        await tx.sourceChunk.upsert({
          where: { id: chunk.chunkId },
          create: {
            id: chunk.chunkId,
            documentId: source.documentId,
            ordinal: chunk.ordinal,
            stableKey: chunk.chunkId,
            content: chunk.text,
            pageNumber: chunk.pageNumber,
            sectionHeading: chunk.sectionHeading,
            included: source.included,
          },
          update: {
            content: chunk.text,
            pageNumber: chunk.pageNumber,
            sectionHeading: chunk.sectionHeading,
            included: source.included,
          },
        });
      }
    }

    for (const run of project.workflowRuns) {
      const runCorrelation =
        project.auditEvents.find((event) => event.runId === run.runId)
          ?.correlationId ?? `${run.runId}-correlation`;
      await tx.workflowRun.upsert({
        where: { id: run.runId },
        create: {
          id: run.runId,
          projectId,
          kind: "REQUIREMENTS_WORKFLOW",
          state: run.state,
          correlationId: runCorrelation,
          provider: project.metadata.demoMode ? "mock" : "openai",
          promptVersion:
            project.promptVersions.find((prompt) => prompt.active)?.version ??
            null,
          isMock: project.metadata.demoMode,
          revisionLoops: run.revisionCount,
          startedAt: new Date(run.startedAt),
          finishedAt: run.completedAt ? new Date(run.completedAt) : null,
          failureCode: run.state === "FAILED" ? "WORKFLOW_FAILED" : null,
          failureMessage: run.blockedReason,
        },
        update: {
          state: run.state,
          revisionLoops: run.revisionCount,
          finishedAt: run.completedAt ? new Date(run.completedAt) : null,
          failureMessage: run.blockedReason,
        },
      });
    }

    for (const prompt of project.promptVersions) {
      await tx.promptVersion.upsert({
        where: { id: prompt.promptId },
        create: {
          id: prompt.promptId,
          name: prompt.workflowStep,
          version: prompt.version,
          sha256: prompt.checksum,
          path: prompt.path,
        },
        update: {
          sha256: prompt.checksum,
          path: prompt.path,
          retiredAt: prompt.active ? null : new Date(),
        },
      });
    }

    for (const usage of project.modelUsage) {
      await tx.modelUsage.upsert({
        where: { id: usage.usageId },
        create: {
          id: usage.usageId,
          projectId,
          runId: usage.runId,
          workflowStep: usage.workflowStep,
          provider: usage.simulated ? "mock" : "openai",
          model: usage.model,
          promptVersion: usage.promptVersion,
          startedAt: new Date(usage.startedAt),
          finishedAt: new Date(
            new Date(usage.startedAt).getTime() + usage.latencyMs,
          ),
          latencyMs: usage.latencyMs,
          inputTokens: usage.inputTokens,
          cachedInputTokens: usage.cachedInputTokens,
          outputTokens: usage.outputTokens,
          reasoningTokens: usage.reasoningTokens,
          totalTokens: usage.totalTokens,
          retryCount: usage.retryCount,
          outcome: usage.outcome,
          estimatedCostMicros:
            usage.estimatedCost == null
              ? null
              : Math.round(usage.estimatedCost * 1_000_000),
          currency: usage.currency,
          pricingVersion: "model-pricing-v1",
          simulated: usage.simulated,
        },
        update: {
          outcome: usage.outcome,
          retryCount: usage.retryCount,
          latencyMs: usage.latencyMs,
        },
      });
    }

    for (const version of project.prdVersions) {
      const attribution = project.auditEvents.findLast(
        (event) =>
          event.relatedArtifactVersion === version.version && event.decision,
      );
      await tx.artifactVersion.upsert({
        where: { id: version.versionId },
        create: {
          id: version.versionId,
          projectId,
          runId: version.relatedRunId,
          previousVersionId: version.previousVersionId,
          artifactType: "PRD",
          version: version.version,
          status: version.version.endsWith("approved") ? "Approved" : "Draft",
          canonicalJson: JSON.stringify(version.snapshot),
          contentSha256: sha256(version.snapshot),
          actorType: version.model ? "Model" : "Human",
          actorId: version.model ?? attribution?.actorId ?? null,
          actorDisplayName:
            version.model ?? attribution?.actorDisplayName ?? null,
          actorRole: version.model ? null : (attribution?.actorRole ?? null),
          identityKind: version.model
            ? "model"
            : (attribution?.identityKind ?? "unknown"),
          changeReason: version.changeReason,
          promptVersion: version.promptVersion,
          model: version.model,
          createdAt: new Date(version.timestamp),
        },
        update: {},
      });
    }

    for (const approval of project.approvals) {
      const attribution = project.auditEvents.findLast(
        (event) =>
          event.actorType === "Human" &&
          event.actorId === approval.actorId &&
          event.decision &&
          ["approval", "finding-decision"].includes(event.decision.kind),
      );
      const artifactVersionId =
        approval.artifactType === "PRD"
          ? project.prdVersions.find(
              (version) =>
                version.snapshot.approval?.approvalId === approval.approvalId,
            )?.versionId
          : project.prdVersions
              .filter(
                (version) =>
                  Date.parse(version.timestamp) <=
                  Date.parse(approval.approvedAt),
              )
              .at(-1)?.versionId;
      if (!artifactVersionId) continue;
      await tx.approval.upsert({
        where: { id: approval.approvalId },
        create: {
          id: approval.approvalId,
          projectId,
          artifactVersionId,
          approvalType: approval.artifactType,
          status: approval.status,
          actorType: approval.actorType,
          actorId: approval.actorId,
          actorDisplayName: approval.actorDisplayName,
          actorRole: approval.persona,
          identityKind: attribution?.identityKind ?? "unknown",
          decisionReason: approval.rationale,
          createdAt: new Date(approval.approvedAt),
        },
        update: { artifactVersionId },
      });
    }

    for (const run of project.workflowRuns) {
      for (const [index, transition] of run.transitions.entries()) {
        const artifactVersionId =
          project.prdVersions.find(
            (version) => version.version === transition.relatedArtifactVersion,
          )?.versionId ?? null;
        const modelCallId = transition.modelCallId
          ? (project.modelUsage.find(
              (usage) =>
                usage.usageId === transition.modelCallId ||
                usage.callId === transition.modelCallId,
            )?.usageId ?? null)
          : null;
        await tx.workflowTransition.upsert({
          where: { id: transition.transitionId },
          create: {
            id: transition.transitionId,
            runId: run.runId,
            sequence: index + 1,
            previousState: transition.previousState,
            newState: transition.newState,
            actorType: transition.actorType,
            actorId: transition.actorId,
            actorDisplayName: transition.actorDisplayName ?? null,
            actorRole: transition.actorRole ?? null,
            identityKind: transition.identityKind ?? "unknown",
            reason: transition.reason,
            artifactVersionId,
            modelCallId,
            createdAt: new Date(transition.timestamp),
          },
          update: {},
        });
      }
    }

    for (const event of project.auditEvents) {
      const relatedArtifactVersionId =
        project.prdVersions.find(
          (version) => version.version === event.relatedArtifactVersion,
        )?.versionId ?? null;
      const modelCallId = event.modelCallId
        ? (project.modelUsage.find(
            (usage) =>
              usage.usageId === event.modelCallId ||
              usage.callId === event.modelCallId,
          )?.usageId ?? null)
        : null;
      await tx.auditEvent.upsert({
        where: { id: event.eventId },
        create: {
          id: event.eventId,
          projectId,
          runId: event.runId,
          eventType: event.decision ? "DECISION" : "WORKFLOW_TRANSITION",
          previousState: event.previousState,
          newState: event.newState,
          actorType: event.actorType,
          actorId: event.actorId,
          actorDisplayName: event.actorDisplayName ?? null,
          actorRole: event.actorRole ?? null,
          identityKind: event.identityKind ?? "unknown",
          decisionKind: event.decision?.kind ?? null,
          stage: event.decision?.stage ?? null,
          documentVersion: event.decision?.documentVersion ?? null,
          decisionJson: event.decision ? JSON.stringify(event.decision) : null,
          beforeSnapshotId: event.decision?.beforeSnapshot.snapshotId ?? null,
          afterSnapshotId: event.decision?.afterSnapshot.snapshotId ?? null,
          supersedesEventId: event.decision?.supersedesEventId ?? null,
          requestKey: event.decision ? event.eventId : null,
          reason: event.reason,
          relatedArtifactVersionId,
          modelCallId,
          correlationId: event.correlationId,
          metadataJson: JSON.stringify(event.metadata),
          occurredAt: new Date(event.timestamp),
        },
        update: {},
      });
    }
  });
  return project;
}

/** Project-scoped reads prevent a snapshot ID from exposing another project. */
export async function getDecisionSnapshot(
  projectId: string,
  snapshotId: string,
): Promise<CanonicalProject> {
  const reference = await prisma.auditEvent.findFirst({
    where: {
      projectId,
      OR: [{ beforeSnapshotId: snapshotId }, { afterSnapshotId: snapshotId }],
    },
    select: { id: true },
  });
  if (!reference)
    throw Object.assign(new Error("The decision snapshot was not found."), {
      code: "NOT_FOUND",
    });
  const record = await prisma.artifactVersion.findFirst({
    where: { id: snapshotId, projectId, artifactType: "PROJECT_SNAPSHOT" },
  });
  if (!record)
    throw Object.assign(new Error("The decision snapshot was not found."), {
      code: "NOT_FOUND",
    });
  const snapshot = CanonicalProjectSchema.parse(
    JSON.parse(record.canonicalJson),
  );
  if (
    createHash("sha256").update(record.canonicalJson).digest("hex") !==
    record.contentSha256
  )
    throw new Error("The decision snapshot failed its integrity check.");
  return snapshot;
}

export async function getProject(
  identifier: string,
): Promise<CanonicalProject> {
  const record = await prisma.project.findFirst({
    where: { OR: [{ id: identifier }, { slug: identifier }] },
  });
  if (!record)
    throw Object.assign(new Error(`Project ${identifier} was not found.`), {
      code: "NOT_FOUND",
    });
  const project = CanonicalProjectSchema.parse(record.snapshot);
  if (
    project.prd &&
    project.prd.status !== "Approved" &&
    project.qualityReport
  ) {
    project.qualityReport = calculateQualityReport(
      project,
      project.reviewFindings,
    );
  }
  return project;
}

export async function listProjects(): Promise<
  Array<{
    id: string;
    slug: string;
    name: string;
    state: string;
    isDemo: boolean;
    updatedAt: string;
  }>
> {
  const projects = await prisma.project.findMany({
    orderBy: { updatedAt: "desc" },
  });
  return projects.map((project) => ({
    ...project,
    updatedAt: project.updatedAt.toISOString(),
    snapshot: undefined,
    createdAt: undefined,
  }));
}

export async function deleteProject(identifier: string): Promise<void> {
  const record = await prisma.project.findFirst({
    where: { OR: [{ id: identifier }, { slug: identifier }] },
    select: { id: true },
  });
  if (!record)
    throw Object.assign(new Error(`Project ${identifier} was not found.`), {
      code: "NOT_FOUND",
    });
  await prisma.project.delete({ where: { id: record.id } });
}

export function newProjectId(): string {
  return `project-${randomUUID()}`;
}
