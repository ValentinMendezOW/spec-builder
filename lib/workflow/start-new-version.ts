import { randomUUID } from "node:crypto";
import { StartNewVersionPayloadSchema } from "@/lib/api/intake-payloads";
import {
  CanonicalProjectSchema,
  IntakeArchiveSchema,
  type CanonicalProject,
} from "@/lib/schemas";

/** Archive the reviewed context privately; prior documents and decisions stay immutable. */
export function startNewVersion(
  raw: CanonicalProject,
  payload: Record<string, unknown>,
  correlationId = `corr-${randomUUID()}`,
): CanonicalProject {
  const input = StartNewVersionPayloadSchema.parse(payload);
  const project = CanonicalProjectSchema.parse(structuredClone(raw));
  if (!project.prd)
    throw Object.assign(
      new Error(
        "Generate the current draft before starting another document version.",
      ),
      { code: "CONFLICT" },
    );
  const previousRun = project.workflowRuns.at(-1)!;
  if (["GENERATING", "REVISING"].includes(previousRun.state))
    throw Object.assign(
      new Error(
        "Wait for the active model operation to finish before starting a new version.",
      ),
      { code: "CONFLICT" },
    );
  const timestamp = new Date(
    Math.max(
      Date.now(),
      Date.parse(project.metadata.updatedAt) + 1,
      Date.parse(
        project.auditEvents.at(-1)?.timestamp ?? project.metadata.updatedAt,
      ) + 1,
    ),
  ).toISOString();
  const versionId =
    project.prdVersions.findLast(
      (version) => version.version === project.prd!.version,
    )?.versionId ?? null;
  if (!versionId)
    throw Object.assign(
      new Error(
        "Save the current document snapshot before starting another version.",
      ),
      { code: "CONFLICT" },
    );
  const archive = IntakeArchiveSchema.parse({
    archiveId: `intake-archive-${randomUUID()}`,
    projectId: project.metadata.projectId,
    runId: previousRun.runId,
    versionId,
    archivedAt: timestamp,
    actorDisplayName: input.actorDisplayName ?? project.metadata.productOwner,
    reason: input.reason,
    metadata: structuredClone(project.metadata),
    sources: structuredClone(project.sources),
    readiness: structuredClone(project.readiness),
    clarificationQuestions: structuredClone(project.clarificationQuestions),
    clarificationAnswers: structuredClone(project.clarificationAnswers),
    stakeholderInputs: structuredClone(project.stakeholderInputs),
    intakeBlockers: structuredClone(project.intakeBlockers),
    intakeDraftOverride: structuredClone(project.intakeDraftOverride),
    qualityReport: structuredClone(project.qualityReport),
    reviewFindings: structuredClone(project.reviewFindings),
    jiraWorkItems: structuredClone(project.jiraWorkItems),
    promptVersions: structuredClone(project.promptVersions),
    intakeConsistency: structuredClone(project.intakeConsistency),
  });
  project.intakeArchives.push(archive);
  previousRun.completedAt ??= timestamp;
  const {
    reason: _reason,
    actorDisplayName: _actor,
    ...metadataUpdates
  } = input;
  void _reason;
  void _actor;
  project.metadata = {
    ...project.metadata,
    ...metadataUpdates,
    updatedAt: timestamp,
  };
  project.prd = null;
  project.readiness = null;
  project.clarificationQuestions = [];
  project.clarificationAnswers = [];
  project.qualityReport = null;
  project.reviewFindings = [];
  project.intakeConsistency = null;
  project.intakeBlockers = [];
  project.intakeDraftOverride = null;
  project.jiraWorkItems = [];
  project.stakeholderInputs = project.stakeholderInputs.map((entry) => ({
    ...entry,
    inputStatus: "Pending",
    response: "",
    updatedAt: timestamp,
  }));
  const runId = `run-${randomUUID()}`;
  const state = project.sources.some(
    (source) => source.included && source.extractionStatus === "Extracted",
  )
    ? ("SOURCES_INGESTED" as const)
    : ("DRAFT_INTAKE" as const);
  project.workflowRuns.push({
    runId,
    projectId: project.metadata.projectId,
    state,
    startedAt: timestamp,
    completedAt: null,
    revisionCount: 0,
    blockedReason: null,
    transitions: [],
  });
  project.auditEvents.push({
    eventId: `audit-${randomUUID()}`,
    projectId: project.metadata.projectId,
    runId,
    previousState: null,
    newState: state,
    timestamp,
    actorType: "Human",
    actorId: "local-user",
    reason:
      "Started a new document version and archived the previous intake and quality context.",
    relatedArtifactVersion: null,
    modelCallId: null,
    correlationId,
    metadata: {
      archiveId: archive.archiveId,
      previousVersionId: versionId,
      previousRunId: previousRun.runId,
    },
  });
  return CanonicalProjectSchema.parse(project);
}
