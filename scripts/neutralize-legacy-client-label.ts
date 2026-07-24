import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import {
  neutralizeCanonicalArtifact,
  neutralizePersistedProjectSnapshot,
  neutralizeLegacySlug,
  neutralizeLegacyText,
} from "@/lib/db/neutralize-legacy-client-label";

function neutralizeNullable(value: string | null): string | null {
  return value === null ? null : neutralizeLegacyText(value);
}

async function main(): Promise<void> {
  const [
    projects,
    sourceDocuments,
    sourceChunks,
    workflowRuns,
    transitions,
    artifacts,
    approvals,
    modelUsage,
    jiraPublications,
    jiraItems,
    auditEvents,
  ] = await Promise.all([
    prisma.project.findMany({
      select: {
        id: true,
        slug: true,
        name: true,
        state: true,
        snapshot: true,
      },
    }),
    prisma.sourceDocument.findMany({
      select: {
        id: true,
        originalName: true,
        sanitizedName: true,
        sourceType: true,
        authority: true,
        extractionWarning: true,
        shortPreview: true,
      },
    }),
    prisma.sourceChunk.findMany({
      select: { id: true, content: true, sectionHeading: true },
    }),
    prisma.workflowRun.findMany({
      select: {
        id: true,
        provider: true,
        promptVersion: true,
        failureCode: true,
        failureMessage: true,
      },
    }),
    prisma.workflowTransition.findMany({
      select: {
        id: true,
        actorId: true,
        actorDisplayName: true,
        reason: true,
      },
    }),
    prisma.artifactVersion.findMany({
      select: {
        id: true,
        projectId: true,
        status: true,
        canonicalJson: true,
        actorId: true,
        actorDisplayName: true,
        changeReason: true,
        promptVersion: true,
        model: true,
      },
    }),
    prisma.approval.findMany({
      select: {
        id: true,
        artifactVersionId: true,
        status: true,
        actorId: true,
        actorDisplayName: true,
        decisionReason: true,
      },
    }),
    prisma.modelUsage.findMany({
      select: {
        id: true,
        provider: true,
        model: true,
        promptVersion: true,
        errorCode: true,
      },
    }),
    prisma.jiraPublication.findMany({
      select: {
        id: true,
        targetBaseUrl: true,
        targetProjectKey: true,
        requestedBy: true,
        confirmedBy: true,
        errorSummary: true,
      },
    }),
    prisma.jiraPublicationItem.findMany({
      select: { id: true, errorCode: true, errorMessage: true },
    }),
    prisma.auditEvent.findMany({
      select: {
        id: true,
        actorId: true,
        actorDisplayName: true,
        reason: true,
        metadataJson: true,
      },
    }),
  ]);

  const neutralizedArtifacts = artifacts.flatMap((artifact) => {
    const neutralized = neutralizeCanonicalArtifact(artifact.canonicalJson);
    return neutralized ? [{ artifact, neutralized }] : [];
  });
  const affectedArtifactIds = new Set(
    neutralizedArtifacts.map(({ artifact }) => artifact.id),
  );
  const invalidatedProjectIds = new Set(
    neutralizedArtifacts
      .filter(
        ({ artifact }) =>
          artifact.status === "Approved" ||
          approvals.some(
            (approval) =>
              approval.artifactVersionId === artifact.id &&
              approval.status === "Approved",
          ),
      )
      .map(({ artifact }) => artifact.projectId),
  );
  const cleanupTimestamp = new Date();
  const neutralizedProjects = projects.map((project) => ({
    ...project,
    originalSlug: project.slug,
    originalName: project.name,
    slug: neutralizeLegacySlug(project.slug),
    name: neutralizeLegacyText(project.name),
    neutralized: neutralizePersistedProjectSnapshot(
      project.snapshot,
      invalidatedProjectIds.has(project.id),
    ),
  }));

  const updates = [
    ...neutralizedProjects.flatMap((project) => {
      const state = project.neutralized.state ?? project.state;
      return project.slug === project.originalSlug &&
        project.name === project.originalName &&
        JSON.stringify(project.neutralized.snapshot) ===
          JSON.stringify(project.snapshot) &&
        state === project.state
        ? []
        : [
            prisma.project.update({
              where: { id: project.id },
              data: {
                slug: project.slug,
                name: project.name,
                state,
                snapshot: JSON.parse(
                  JSON.stringify(project.neutralized.snapshot),
                ) as Prisma.InputJsonValue,
              },
            }),
          ];
    }),
    ...sourceDocuments.flatMap((source) => {
      const data = {
        originalName: neutralizeLegacyText(source.originalName),
        sanitizedName: neutralizeLegacyText(source.sanitizedName),
        sourceType: neutralizeLegacyText(source.sourceType),
        authority: neutralizeLegacyText(source.authority),
        extractionWarning: neutralizeNullable(source.extractionWarning),
        shortPreview: neutralizeLegacyText(source.shortPreview),
      };
      return Object.entries(data).every(
        ([key, value]) => value === source[key as keyof typeof data],
      )
        ? []
        : [
            prisma.sourceDocument.update({
              where: { id: source.id },
              data,
            }),
          ];
    }),
    ...sourceChunks.flatMap((chunk) => {
      const content = neutralizeLegacyText(chunk.content);
      const sectionHeading = neutralizeNullable(chunk.sectionHeading);
      return content === chunk.content &&
        sectionHeading === chunk.sectionHeading
        ? []
        : [
            prisma.sourceChunk.update({
              where: { id: chunk.id },
              data: { content, sectionHeading },
            }),
          ];
    }),
    ...workflowRuns.flatMap((run) => {
      const data = {
        provider: neutralizeLegacyText(run.provider),
        promptVersion: neutralizeNullable(run.promptVersion),
        failureCode: neutralizeNullable(run.failureCode),
        failureMessage: neutralizeNullable(run.failureMessage),
      };
      return Object.entries(data).every(
        ([key, value]) => value === run[key as keyof typeof data],
      )
        ? []
        : [
            prisma.workflowRun.update({
              where: { id: run.id },
              data,
            }),
          ];
    }),
    ...transitions.flatMap((transition) => {
      const data = {
        actorId: neutralizeNullable(transition.actorId),
        actorDisplayName: neutralizeNullable(transition.actorDisplayName),
        reason: neutralizeLegacyText(transition.reason),
      };
      return Object.entries(data).every(
        ([key, value]) => value === transition[key as keyof typeof data],
      )
        ? []
        : [
            prisma.workflowTransition.update({
              where: { id: transition.id },
              data,
            }),
          ];
    }),
    ...neutralizedArtifacts.map(({ artifact, neutralized }) =>
      prisma.artifactVersion.update({
        where: { id: artifact.id },
        data: {
          ...neutralized,
          status: "Redacted",
          changeReason: `${neutralizeLegacyText(
            artifact.changeReason,
          )} Client-identifying language removed; prior approval invalidated.`,
          actorId: neutralizeNullable(artifact.actorId),
          actorDisplayName: neutralizeNullable(artifact.actorDisplayName),
          promptVersion: neutralizeNullable(artifact.promptVersion),
          model: neutralizeNullable(artifact.model),
        },
      }),
    ),
    ...artifacts.flatMap((artifact) => {
      if (affectedArtifactIds.has(artifact.id)) return [];
      const data = {
        actorId: neutralizeNullable(artifact.actorId),
        actorDisplayName: neutralizeNullable(artifact.actorDisplayName),
        changeReason: neutralizeLegacyText(artifact.changeReason),
        promptVersion: neutralizeNullable(artifact.promptVersion),
        model: neutralizeNullable(artifact.model),
      };
      return Object.entries(data).every(
        ([key, value]) => value === artifact[key as keyof typeof data],
      )
        ? []
        : [
            prisma.artifactVersion.update({
              where: { id: artifact.id },
              data,
            }),
          ];
    }),
    ...approvals.flatMap((approval) => {
      const data = {
        actorId: neutralizeLegacyText(approval.actorId),
        actorDisplayName: neutralizeLegacyText(approval.actorDisplayName),
        decisionReason: neutralizeNullable(approval.decisionReason),
      };
      return Object.entries(data).every(
        ([key, value]) => value === approval[key as keyof typeof data],
      )
        ? []
        : [
            prisma.approval.update({
              where: { id: approval.id },
              data,
            }),
          ];
    }),
    ...modelUsage.flatMap((usage) => {
      const data = {
        provider: neutralizeLegacyText(usage.provider),
        model: neutralizeLegacyText(usage.model),
        promptVersion: neutralizeLegacyText(usage.promptVersion),
        errorCode: neutralizeNullable(usage.errorCode),
      };
      return Object.entries(data).every(
        ([key, value]) => value === usage[key as keyof typeof data],
      )
        ? []
        : [
            prisma.modelUsage.update({
              where: { id: usage.id },
              data,
            }),
          ];
    }),
    ...jiraPublications.flatMap((publication) => {
      const data = {
        targetBaseUrl: neutralizeNullable(publication.targetBaseUrl),
        targetProjectKey: neutralizeLegacyText(publication.targetProjectKey),
        requestedBy: neutralizeLegacyText(publication.requestedBy),
        confirmedBy: neutralizeNullable(publication.confirmedBy),
        errorSummary: neutralizeNullable(publication.errorSummary),
      };
      return Object.entries(data).every(
        ([key, value]) => value === publication[key as keyof typeof data],
      )
        ? []
        : [
            prisma.jiraPublication.update({
              where: { id: publication.id },
              data,
            }),
          ];
    }),
    ...jiraItems.flatMap((item) => {
      const errorCode = neutralizeNullable(item.errorCode);
      const errorMessage = neutralizeNullable(item.errorMessage);
      return errorCode === item.errorCode && errorMessage === item.errorMessage
        ? []
        : [
            prisma.jiraPublicationItem.update({
              where: { id: item.id },
              data: { errorCode, errorMessage },
            }),
          ];
    }),
    ...auditEvents.flatMap((event) => {
      const data = {
        actorId: neutralizeNullable(event.actorId),
        actorDisplayName: neutralizeNullable(event.actorDisplayName),
        reason: neutralizeLegacyText(event.reason),
        metadataJson: neutralizeNullable(event.metadataJson),
      };
      return Object.entries(data).every(
        ([key, value]) => value === event[key as keyof typeof data],
      )
        ? []
        : [
            prisma.auditEvent.update({
              where: { id: event.id },
              data,
            }),
          ];
    }),
    ...(affectedArtifactIds.size > 0
      ? [
          prisma.approval.updateMany({
            where: {
              artifactVersionId: { in: [...affectedArtifactIds] },
              status: "Approved",
            },
            data: { status: "Revoked", revokedAt: cleanupTimestamp },
          }),
        ]
      : []),
    ...neutralizedProjects.flatMap((project) => {
      if (!invalidatedProjectIds.has(project.id)) return [];
      const runId = project.neutralized.runId;
      return runId
        ? [
            prisma.workflowRun.update({
              where: { id: runId },
              data: { state: "HUMAN_REVIEW", finishedAt: null },
            }),
          ]
        : [];
    }),
    prisma.promptVersion.upsert({
      where: { id: "prompt-brd-authoring-v3" },
      create: {
        id: "prompt-brd-authoring-v3",
        name: "authoring",
        version: "brd-authoring-v3",
        sha256:
          "fda320f9f871c58f67a23825c8b277c2110c58b5ec995084384f0fb26ec5d048",
        path: "prompts/brd-authoring-v3.md",
      },
      update: {
        sha256:
          "fda320f9f871c58f67a23825c8b277c2110c58b5ec995084384f0fb26ec5d048",
        path: "prompts/brd-authoring-v3.md",
        retiredAt: null,
      },
    }),
    prisma.promptVersion.upsert({
      where: { id: "prompt-brd-independent-review-v3" },
      create: {
        id: "prompt-brd-independent-review-v3",
        name: "review",
        version: "brd-independent-review-v3",
        sha256:
          "299f3a3808473c76b241dccfd737404039ac22449567bd5c740a8f6e33bd6d1c",
        path: "prompts/brd-independent-review-v3.md",
      },
      update: {
        sha256:
          "299f3a3808473c76b241dccfd737404039ac22449567bd5c740a8f6e33bd6d1c",
        path: "prompts/brd-independent-review-v3.md",
        retiredAt: null,
      },
    }),
    prisma.promptVersion.updateMany({
      where: {
        id: {
          in: [
            "prompt-brd-authoring-v1",
            "prompt-brd-authoring-v2",
            "prompt-brd-independent-review-v1",
            "prompt-brd-independent-review-v2",
          ],
        },
      },
      data: {
        path: "prompts/retired-client-prompt-removed.md",
        sha256:
          "cdbe6938ea071a9d32baf0d97d7237bce60283efc5c6a6f4f44b83252599426b",
        retiredAt: cleanupTimestamp,
      },
    }),
  ];

  if (updates.length > 0) await prisma.$transaction(updates);

  const persistedRows = await Promise.all([
    prisma.project.findMany(),
    prisma.sourceDocument.findMany(),
    prisma.sourceChunk.findMany(),
    prisma.workflowRun.findMany(),
    prisma.workflowTransition.findMany(),
    prisma.artifactVersion.findMany(),
    prisma.promptVersion.findMany(),
    prisma.modelUsage.findMany(),
    prisma.approval.findMany(),
    prisma.jiraPublication.findMany(),
    prisma.jiraPublicationItem.findMany(),
    prisma.auditEvent.findMany(),
  ]);
  const serializedRows = JSON.stringify(persistedRows);
  if (neutralizeLegacyText(serializedRows) !== serializedRows) {
    throw new Error(
      "Legacy client-label cleanup did not cover every persisted field.",
    );
  }
}

void main().finally(() => prisma.$disconnect());
