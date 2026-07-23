import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import type { ProjectRouteContext } from "@/lib/api/action-route";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import { prisma } from "@/lib/db/client";
import { JiraCloudAdapter } from "@/lib/jira";
import { assertDownstreamDeliveryEnabled } from "@/lib/product-scope";
import { CanonicalProjectSchema, type Approval } from "@/lib/schemas";
import { transitionWorkflow } from "@/lib/workflow";

const PublishRequestSchema = z
  .object({
    secondConfirmation: z.literal(true),
    confirmProjectKey: z.string().trim().min(2).max(20),
    idempotencyReference: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._:-]{8,160}$/),
    approvalRationale: z.string().trim().min(10).max(4_000),
    actorId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._:-]{1,160}$/)
      .default("demo-administrator"),
    actorDisplayName: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .default("Demo Administrator"),
  })
  .strict();

type StoredPublication = Prisma.JiraPublicationGetPayload<{
  include: { items: true };
}>;

function replayPublication(
  prior: StoredPublication,
  expected: { projectId: string; targetKey: string; payloadHash: string },
  correlation: string,
) {
  if (
    prior.projectId !== expected.projectId ||
    prior.targetProjectKey !== expected.targetKey ||
    prior.payloadSha256 !== expected.payloadHash
  ) {
    throw Object.assign(
      new Error(
        "The idempotency reference was already used for a different project, target, or payload.",
      ),
      { code: "CONFLICT" },
    );
  }
  return ok(
    {
      status: prior.status,
      idempotencyReference: prior.idempotencyKey,
      replayed: true,
      issues: prior.errorSummary ? JSON.parse(prior.errorSummary) : [],
      items: prior.items.map((item) => ({
        externalId: item.temporaryId,
        success: item.outcome === "Published",
        jiraId: item.jiraId,
        jiraKey: item.jiraKey,
        error: item.errorMessage,
      })),
    },
    correlation,
  );
}

export async function POST(request: Request, context: ProjectRouteContext) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    assertDownstreamDeliveryEnabled();
    const { projectId } = await context.params;
    const input = PublishRequestSchema.parse(await request.json());
    const project = structuredClone(await getProject(projectId));
    const targetKey =
      project.metadata.jiraProjectKey ?? process.env.JIRA_PROJECT_KEY ?? "";
    const payloadHash = createHash("sha256")
      .update(JSON.stringify(project.jiraWorkItems))
      .digest("hex");
    const prior = await prisma.jiraPublication.findUnique({
      where: { idempotencyKey: input.idempotencyReference },
      include: { items: true },
    });
    if (prior) {
      return replayPublication(
        prior,
        {
          projectId: project.metadata.projectId,
          targetKey,
          payloadHash,
        },
        id,
      );
    }

    if (project.prd?.status !== "Approved" || !project.prd.approval)
      throw Object.assign(
        new Error("The canonical PRD must be human-approved."),
        { code: "FORBIDDEN" },
      );
    if (project.workflowRuns.at(-1)?.state !== "JIRA_DRY_RUN")
      throw Object.assign(
        new Error(
          "A successful Jira dry run is required immediately before publication.",
        ),
        { code: "CONFLICT" },
      );
    if (input.confirmProjectKey !== targetKey)
      throw Object.assign(
        new Error(
          "The second-confirmation project key does not match the configured target.",
        ),
        { code: "CONFLICT" },
      );
    const timestamp = new Date().toISOString();
    const approval: Approval = {
      approvalId: `approval-jira-${randomUUID()}`,
      projectId: project.metadata.projectId,
      artifactType: "Jira publication",
      artifactId: `jira-payload-${input.idempotencyReference}`,
      status: "Approved",
      actorType: "Human",
      actorId: input.actorId,
      actorDisplayName: input.actorDisplayName,
      persona: "Administrator",
      rationale: input.approvalRationale,
      approvedAt: timestamp,
    };
    project.approvals.push(approval);
    for (const item of project.jiraWorkItems)
      item.humanApprovalStatus = "Approved";
    await persistProjectSnapshot(
      CanonicalProjectSchema.parse(project),
      projectId === "demo" ? "demo" : undefined,
    );

    const adapter = JiraCloudAdapter.fromEnv();
    const result = await adapter.publish({
      projectKey: targetKey,
      items: project.jiraWorkItems,
      prdApproved: true,
      approval,
      secondConfirmation: input.secondConfirmation,
      idempotencyReference: input.idempotencyReference,
    });

    const run = project.workflowRuns.at(-1)!;
    if (result.status === "Published") {
      for (const item of project.jiraWorkItems)
        item.publicationStatus = "Published";
      const transition = transitionWorkflow(run, {
        newState: "JIRA_PUBLISHED",
        timestamp,
        actorType: "Human",
        actorId: input.actorId,
        reason: `Published ${result.items.length} work items after explicit confirmation.`,
        relatedArtifactVersion: project.prd.version,
        correlationId: id,
      });
      project.workflowRuns[project.workflowRuns.length - 1] = transition.run;
      project.auditEvents.push(transition.auditEvent);
    } else {
      project.auditEvents.push({
        eventId: `audit-jira-${randomUUID()}`,
        projectId: project.metadata.projectId,
        runId: run.runId,
        previousState: null,
        newState: null,
        timestamp,
        actorType: "Human",
        actorId: input.actorId,
        reason: `Jira publication attempt ended with status ${result.status}.`,
        relatedArtifactVersion: project.prd.version,
        modelCallId: null,
        correlationId: id,
        metadata: {
          itemCount: project.jiraWorkItems.length,
          outcome: result.status,
        },
      });
    }
    project.metadata.updatedAt = timestamp;
    await persistProjectSnapshot(
      CanonicalProjectSchema.parse(project),
      projectId === "demo" ? "demo" : undefined,
    );

    const artifact =
      project.prdVersions.find(
        (version) => version.version === project.prd?.version,
      ) ?? project.prdVersions.at(-1);
    if (!artifact)
      throw new Error(
        "An approved, locked PRD version is required for Jira publication auditing.",
      );
    const publicationId = `jira-publication-${randomUUID()}`;
    await prisma.jiraPublication.create({
      data: {
        id: publicationId,
        projectId: project.metadata.projectId,
        runId: run.runId,
        artifactVersionId: artifact.versionId,
        approvalId: approval.approvalId,
        idempotencyKey: input.idempotencyReference,
        mode: "JIRA_CLOUD",
        status: result.status,
        targetBaseUrl: process.env.JIRA_BASE_URL ?? null,
        targetProjectKey: targetKey,
        payloadSha256: payloadHash,
        itemCount: project.jiraWorkItems.length,
        requestedBy: input.actorDisplayName,
        confirmedBy: input.actorDisplayName,
        completedAt: new Date(),
        errorSummary: result.issues.length
          ? JSON.stringify(result.issues)
          : null,
        items: {
          create: result.items.map((item) => ({
            id: `jira-publication-item-${randomUUID()}`,
            temporaryId: item.externalId,
            workType:
              project.jiraWorkItems.find(
                (candidate) => candidate.externalId === item.externalId,
              )?.workType ?? "Story",
            parentTemporaryId:
              project.jiraWorkItems.find(
                (candidate) => candidate.externalId === item.externalId,
              )?.parentExternalId ?? null,
            requestSha256: payloadHash,
            outcome: item.success ? "Published" : "Failed",
            jiraId: item.jiraId,
            jiraKey: item.jiraKey,
            attemptCount: 1,
            errorMessage: item.error,
            attemptedAt: new Date(),
          })),
        },
      },
    });
    return ok(result, id, result.status === "Published" ? 201 : 409);
  } catch (error) {
    return routeError(error, id);
  }
}
