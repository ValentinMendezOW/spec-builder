import { randomUUID } from "node:crypto";
import { SetDocumentLanguagePayloadSchema } from "@/lib/api/intake-payloads";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import {
  INTAKE_LANGUAGE_BINDING_KIND,
  INTAKE_LANGUAGE_BINDING_REASON,
  intakeBlockerFingerprint,
  refreshIntakeBlockers,
} from "@/lib/workflow/intake-blockers";

/** Configure the next draft; saved documents can change language only through a new version. */
export function setDocumentLanguage(
  raw: CanonicalProject,
  payload: Record<string, unknown>,
  correlationId = `corr-${randomUUID()}`,
): CanonicalProject {
  const input = SetDocumentLanguagePayloadSchema.parse(payload);
  const project = CanonicalProjectSchema.parse(structuredClone(raw));
  if (project.prd)
    throw Object.assign(
      new Error(
        "Start a new BRD version to change the language of a saved document.",
      ),
      { code: "CONFLICT" },
    );
  const run = project.workflowRuns.at(-1)!;
  if (
    ![
      "DRAFT_INTAKE",
      "SOURCES_INGESTED",
      "READINESS_ANALYZED",
      "CLARIFICATION_REQUIRED",
      "READY_TO_GENERATE",
      "BLOCKED",
    ].includes(run.state)
  )
    throw Object.assign(
      new Error(
        "Wait for the active operation to finish before changing the BRD language.",
      ),
      { code: "CONFLICT" },
    );
  if (project.metadata.outputLanguage === input.outputLanguage) return project;
  // Resolve legacy hydration or pre-existing stale evidence against the old
  // context first. The binding below grants no carry-forward for content edits.
  refreshIntakeBlockers(project);
  const previousIntakeBlockerFingerprint = intakeBlockerFingerprint(project);
  const previousLanguage = project.metadata.outputLanguage;
  const timestamp = new Date(
    Math.max(
      Date.now(),
      Date.parse(project.metadata.updatedAt) + 1,
      Date.parse(
        project.auditEvents.at(-1)?.timestamp ?? project.metadata.updatedAt,
      ) + 1,
    ),
  ).toISOString();
  project.metadata.outputLanguage = input.outputLanguage;
  project.metadata.updatedAt = timestamp;
  project.auditEvents.push({
    eventId: `audit-${randomUUID()}`,
    projectId: project.metadata.projectId,
    runId: run.runId,
    previousState: run.state,
    newState: run.state,
    timestamp,
    actorType: "Human",
    actorId: "local-user",
    reason: INTAKE_LANGUAGE_BINDING_REASON,
    relatedArtifactVersion: null,
    modelCallId: null,
    correlationId,
    metadata: {
      kind: INTAKE_LANGUAGE_BINDING_KIND,
      previousLanguage,
      outputLanguage: input.outputLanguage,
      previousIntakeBlockerFingerprint,
      intakeBlockerFingerprint: intakeBlockerFingerprint(project),
      actorDisplayName: input.actorDisplayName ?? project.metadata.productOwner,
    },
  });
  refreshIntakeBlockers(project);
  return CanonicalProjectSchema.parse(project);
}
