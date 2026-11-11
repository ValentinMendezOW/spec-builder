import { requestActor, payloadActor } from "@/lib/api/request-actor";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createDemoProject } from "@/fixtures/demo-project";
import { activeTemplateId } from "@/lib/product-scope";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import {
  newProjectId,
  listProjects,
  persistProjectSnapshot,
} from "@/lib/db/projects";
import { CanonicalProjectSchema } from "@/lib/schemas";
import {
  OnboardingDraftSchema,
  onboardingContext,
} from "@/lib/api/onboarding-schema";
import { publicProject } from "@/lib/api/project-service";

const CreateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    product: z.string().trim().min(1).max(200),
    businessDomain: z.string().trim().min(1).max(200),
    businessOwner: z.string().trim().min(1).max(200),
    productOwner: z.string().trim().min(1).max(200),
    targetAudience: z.array(z.string().trim().min(1).max(200)).min(1),
    targetRelease: z.string().trim().min(1).max(100).nullable().default(null),
    outputLanguage: z.enum(["English", "Spanish"]).default("English"),
    prdTemplateId: z
      .enum(["brd-standard-v1", "prd-standard-v1"])
      .default(activeTemplateId),
    technologyProfileId: z
      .enum([
        "generic-banking-web-application-v1",
        "generic-api-and-microservice-v1",
      ])
      .default("generic-banking-web-application-v1"),
    jiraProjectKey: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]{1,19}$/)
      .nullable()
      .default(null),
    jiraHierarchyPreference: z
      .enum(["Epic > Story", "Epic > Story > Subtask"])
      .default("Epic > Story"),
    riskClassification: z
      .enum(["Low", "Moderate", "High", "Critical"])
      .default("Moderate"),
    notes: z.string().max(4_000).default(""),
    onboarding: OnboardingDraftSchema.optional(),
  })
  .strict();

export async function GET(request: Request) {
  const id = correlationId(request);
  try {
    return ok(await listProjects(), id);
  } catch (error) {
    return routeError(error, id);
  }
}

export async function POST(request: Request) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const input = CreateProjectSchema.parse(await request.json());
    const actor = requestActor(request) ?? payloadActor({});
    const { onboarding, ...metadataInput } = input;
    const context = onboarding ? onboardingContext(onboarding) : null;
    const now = new Date().toISOString();
    const projectId = newProjectId();
    const runId = `run-${randomUUID()}`;
    const demoMode = process.env.DEMO_MODE !== "false";
    const project = createDemoProject();
    project.metadata = {
      ...metadataInput,
      notes: [context?.notes, metadataInput.notes].filter(Boolean).join("\n"),
      scopeNotes: context?.scopeNotes ?? "",
      projectId,
      demoMode,
      createdAt: now,
      updatedAt: now,
    };
    if (demoMode) {
      const seededSource = project.sources[0];
      if (!seededSource) throw new Error("The demo source fixture is missing.");
      const documentId = `src-demo-${projectId.slice("project-".length)}`;
      seededSource.documentId = documentId;
      seededSource.projectId = projectId;
      seededSource.chunks = seededSource.chunks.map((chunk, index) => ({
        ...chunk,
        chunkId: `${documentId}-c${String(index + 1).padStart(3, "0")}`,
        documentId,
      }));
      project.sources = [seededSource];
    } else {
      project.sources = [];
    }
    project.readiness = null;
    project.clarificationQuestions = [];
    project.clarificationAnswers = [];
    project.stakeholderInputs = (onboarding?.stakeholders ?? [])
      .filter((entry) => entry.name.trim())
      .map((entry) => ({
        stakeholderId: `stakeholder-${randomUUID()}`,
        name: entry.name.trim(),
        targetRole: entry.role,
        inputStatus: "Pending" as const,
        response: "",
        updatedAt: now,
      }));
    project.draftFeedback = [];
    project.intakeConsistency = null;
    project.intakeBlockers = [];
    project.intakeDraftOverride = null;
    project.intakeArchives = [];
    project.prd = null;
    project.prdVersions = [];
    project.reviewFindings = [];
    project.qualityReport = null;
    project.jiraWorkItems = [];
    project.approvals = [];
    project.modelUsage = [];
    project.workflowRuns = [
      {
        runId,
        projectId,
        state: demoMode ? "SOURCES_INGESTED" : "DRAFT_INTAKE",
        startedAt: now,
        completedAt: null,
        revisionCount: 0,
        blockedReason: null,
        transitions: [],
      },
    ];
    project.auditEvents = [
      {
        eventId: `audit-${randomUUID()}`,
        projectId,
        runId,
        previousState: null,
        newState: demoMode ? "SOURCES_INGESTED" : "DRAFT_INTAKE",
        timestamp: now,
        actorType: "Human",
        actorId: actor.actorId ?? "unrecorded",
        actorDisplayName: actor.actorDisplayName,
        actorRole: actor.actorRole,
        identityKind: actor.identityKind,
        reason: demoMode
          ? "Created a requirements project with the Alta Digital PyME source pack."
          : "Created a requirements project.",
        relatedArtifactVersion: null,
        modelCallId: null,
        correlationId: id,
        metadata: {
          sourceCount: project.sources.length,
          plannedStakeholderCount: project.stakeholderInputs.length,
          guidedOnboarding: Boolean(onboarding),
        },
      },
    ];
    return ok(
      publicProject(
        await persistProjectSnapshot(CanonicalProjectSchema.parse(project)),
      ),
      id,
      201,
    );
  } catch (error) {
    return routeError(error, id);
  }
}
