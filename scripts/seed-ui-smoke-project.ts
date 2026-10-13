import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

import template from "@/config/templates/brd-standard-v1.json";
import { prisma } from "@/lib/db/client";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import {
  CanonicalProjectSchema,
  PRDDocumentSchema,
  type CanonicalProject,
} from "@/lib/schemas";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const syntheticContext =
  "This is dedicated synthetic UI release-smoke data. It contains no real people, customer data, credentials, regulatory claims, live model output, or human sign-off. The two synthetic sandbox rules are used only to exercise document navigation, source evidence, version history, edits, and feedback. A synthetic review item intentionally remains open.";
const statements = [
  "The synthetic sandbox must create one request identifier for each synthetic request.",
  "The synthetic sandbox must retrieve a synthetic request by its identifier for its synthetic owner.",
];

export function createSyntheticUiSmokeProject(): CanonicalProject {
  const key = randomUUID();
  const projectId = `synthetic-ui-smoke-${key}`;
  const runId = `${projectId}-run`;
  const sourceId = `${projectId}-source`;
  const now = new Date().toISOString();
  const parts = [syntheticContext, ...statements];
  const sourceText = parts.join("\n");
  const chunks = parts.map((text, ordinal) => ({
    chunkId: `${projectId}-chunk-${ordinal}`,
    documentId: sourceId,
    ordinal,
    text,
    shortPreview: text.slice(0, 280),
    pageNumber: null,
    sectionHeading: ordinal
      ? `Synthetic sandbox rule ${ordinal}`
      : "Synthetic smoke context",
    checksum: sha256(text),
  }));
  const reference = (ordinal: number) => ({
    documentId: sourceId,
    chunkId: chunks[ordinal]!.chunkId,
    pageNumber: null,
    sectionHeading: chunks[ordinal]!.sectionHeading,
    shortEvidenceSnippet: chunks[ordinal]!.text.slice(0, 500),
    sourceAuthority: "Authoritative" as const,
  });
  const functionalSection =
    template.sections.find(
      (section) =>
        /functional/i.test(section.title) &&
        !/non-functional/i.test(section.title),
    ) ?? template.sections[0]!;
  const requirements = statements.map((statement, index) => ({
    requirementId: `REQ-FUN-${String(index + 1).padStart(3, "0")}`,
    category: "Functional" as const,
    title: `Synthetic UI sandbox rule ${index + 1}`,
    requirementStatement: statement,
    rationale:
      "Only a dedicated release-smoke fixture; no real business or compliance claim.",
    priority: "Medium" as const,
    status: "Proposed" as const,
    owner: "Synthetic smoke owner",
    sourceReferences: [reference(index + 1)],
    inference: false,
    confidenceLabel: "High" as const,
    acceptanceCriteria: [
      {
        criterionId: `${projectId}-criterion-${index}`,
        statement: `Given only synthetic inputs, when this sandbox rule is exercised, then verify: ${statement}`,
        given: "Synthetic inputs only",
        when: "The synthetic sandbox rule is exercised",
        then: statement,
        reviewStatus: "Draft" as const,
      },
    ],
    dependencies: [],
    relatedRisks: [],
    openQuestions: [],
    proposedJiraGrouping: "Synthetic sandbox; external writes excluded",
    reviewStatus: "Draft" as const,
    humanApprovalStatus: "Not approved" as const,
  }));
  const prd = PRDDocumentSchema.parse({
    documentId: `${projectId}-brd`,
    projectId,
    title: "Synthetic UI release-smoke BRD — unapproved",
    version: "0.1",
    status: "Draft",
    language: "English",
    templateId: "brd-standard-v1",
    promptVersion: "synthetic-ui-seed-v1",
    generatedBy: "Synthetic UI seed; no provider invoked",
    createdAt: now,
    updatedAt: now,
    sections: template.sections.map((section) => ({
      sectionId: section.id,
      title: section.title,
      order: section.order,
      requirementLevel:
        section.requirementLevel === "required"
          ? "Required"
          : section.requirementLevel === "recommended"
            ? "Recommended"
            : "Optional",
      status: "Draft",
      content:
        section.id === functionalSection.id
          ? statements.join("\n")
          : syntheticContext,
      requirementIds:
        section.id === functionalSection.id
          ? requirements.map((requirement) => requirement.requirementId)
          : [],
      sourceReferences: [reference(0)],
    })),
    objectives: [],
    stakeholders: [],
    userJourneys: [],
    requirements,
    dependencies: [],
    risks: [],
    openQuestions: [],
    decisions: [],
    sourceAppendix: [sourceId],
    changeLog: [],
    approval: null,
  });
  const findingId = `${projectId}-finding`;
  return CanonicalProjectSchema.parse({
    schemaVersion: "1.0",
    metadata: {
      projectId,
      name: `Synthetic UI release smoke ${key.slice(0, 8)}`,
      product: "Synthetic UI sandbox only",
      businessDomain: "Synthetic internal operations",
      businessOwner: "Synthetic business owner",
      productOwner: "Synthetic smoke owner",
      targetAudience: ["Synthetic smoke operator"],
      targetRelease: "Synthetic release verification only",
      outputLanguage: "English",
      prdTemplateId: "brd-standard-v1",
      technologyProfileId: "generic-banking-web-application-v1",
      jiraProjectKey: null,
      jiraHierarchyPreference: "Epic > Story",
      riskClassification: "Low",
      notes:
        "Named BA / SME reviewer: Synthetic reviewer (no sign-off)\nDomain Quality Guide threshold: 100",
      scopeNotes: syntheticContext,
      demoMode: false,
      createdAt: now,
      updatedAt: now,
    },
    sources: [
      {
        documentId: sourceId,
        projectId,
        filename: "synthetic-ui-release-smoke.md",
        mimeType: "text/markdown",
        extension: "md",
        sizeBytes: Buffer.byteLength(sourceText),
        checksum: sha256(sourceText),
        preview: syntheticContext.slice(0, 280),
        sourceType: "Business input",
        authority: "Authoritative",
        included: true,
        extractionStatus: "Extracted",
        warnings: [],
        chunks,
        createdAt: now,
      },
    ],
    readiness: null,
    clarificationQuestions: [],
    clarificationAnswers: [],
    stakeholderInputs: [
      "Business Analyst",
      "Product Owner",
      "Architect",
      "Risk or Control Reviewer",
    ].map((targetRole, index) => ({
      stakeholderId: `${projectId}-stakeholder-${index}`,
      name: `Synthetic ${targetRole}`,
      targetRole,
      inputStatus: "Pending",
      response: "",
      updatedAt: now,
    })),
    intakeArchives: [],
    intakeConsistency: null,
    draftFeedback: [],
    prd,
    prdVersions: [
      {
        versionId: `${projectId}-version-0-1`,
        projectId,
        version: "0.1",
        timestamp: now,
        actor: "Synthetic release-smoke seed",
        changeReason:
          "Seeded explicitly synthetic UI-only smoke document; no provider call or approval.",
        promptVersion: null,
        model: null,
        relatedRunId: runId,
        previousVersionId: null,
        snapshot: structuredClone(prd),
      },
    ],
    reviewFindings: [
      {
        findingId,
        severity: "High",
        category: "Synthetic review decision remains open",
        affectedSection: functionalSection.title,
        affectedRequirementIds: requirements.map(
          (requirement) => requirement.requirementId,
        ),
        explanation:
          "This intentionally unresolved synthetic item exercises finding navigation. It is not an assessment of real user artifacts.",
        evidence: [chunks[1]!.text, chunks[2]!.text],
        proposedRemediation:
          "Retain this synthetic review state; do not approve artifacts during the hosted UI smoke.",
        humanJudgmentRequired: true,
        source: "Deterministic",
        status: "Open",
      },
    ],
    qualityReport: {
      reportId: `${projectId}-blocked-qa`,
      projectId,
      generatedAt: now,
      metrics: [
        {
          metricId: `${projectId}-pending-review-metric`,
          label: "Synthetic pending review only",
          numerator: 0,
          denominator: 1,
          calculation:
            "The synthetic manual review remains open. No real quality approval is claimed.",
          status: "Blocked",
          relatedFindingIds: [findingId],
        },
      ],
      compositePercent: 0,
      approvalAllowed: false,
      jiraReady: false,
      sectionScores: [],
    },
    jiraWorkItems: [],
    approvals: [],
    workflowRuns: [
      {
        runId,
        projectId,
        state: "HUMAN_REVIEW",
        startedAt: now,
        completedAt: null,
        revisionCount: 0,
        blockedReason: null,
        transitions: [],
      },
    ],
    promptVersions: [],
    modelUsage: [],
    auditEvents: [
      {
        eventId: `${projectId}-seed-audit`,
        projectId,
        runId,
        previousState: null,
        newState: null,
        timestamp: now,
        actorType: "System",
        actorId: "synthetic-ui-smoke-seed",
        reason:
          "Created explicitly synthetic unapproved UI release-smoke data. No provider call or human approval.",
        relatedArtifactVersion: "0.1",
        modelCallId: null,
        correlationId: `${projectId}-seed-correlation`,
        metadata: { synthetic: true, providerCalls: 0 },
      },
    ],
  });
}

function retainedFingerprint(
  records: Array<{ id: string; snapshot: unknown }>,
): string {
  return sha256(
    JSON.stringify(
      records
        .map((record) => ({
          id: record.id,
          snapshotHash: sha256(JSON.stringify(record.snapshot)),
        }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    ),
  );
}

export async function seedSyntheticUiSmokeProject() {
  const project = createSyntheticUiSmokeProject();
  const projectId = project.metadata.projectId;
  const before = await prisma.project.findMany({
    select: { id: true, snapshot: true },
  });
  const collisions = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    }),
    prisma.sourceDocument.findUnique({
      where: { id: project.sources[0]!.documentId },
      select: { id: true },
    }),
    prisma.sourceChunk.findMany({
      where: {
        id: { in: project.sources[0]!.chunks.map((chunk) => chunk.chunkId) },
      },
      select: { id: true },
    }),
    prisma.workflowRun.findUnique({
      where: { id: project.workflowRuns[0]!.runId },
      select: { id: true },
    }),
    prisma.artifactVersion.findUnique({
      where: { id: project.prdVersions[0]!.versionId },
      select: { id: true },
    }),
    prisma.auditEvent.findUnique({
      where: { id: project.auditEvents[0]!.eventId },
      select: { id: true },
    }),
  ]);
  if (
    collisions.some((record) =>
      Array.isArray(record) ? record.length > 0 : record !== null,
    )
  )
    throw Object.assign(new Error("SYNTHETIC_IDENTIFIER_COLLISION"), {
      code: "SYNTHETIC_IDENTIFIER_COLLISION",
    });
  if (
    project.approvals.length ||
    project.modelUsage.length ||
    evaluateCanonicalExportApproval(project).allowed
  )
    throw new Error("SYNTHETIC_APPROVAL_INVARIANT");
  await persistProjectSnapshot(project, projectId);
  const persisted = await getProject(projectId);
  const after = await prisma.project.findMany({
    where: { id: { not: projectId } },
    select: { id: true, snapshot: true },
  });
  if (retainedFingerprint(before) !== retainedFingerprint(after))
    throw Object.assign(new Error("RETAINED_SNAPSHOTS_CHANGED"), {
      code: "RETAINED_SNAPSHOTS_CHANGED",
    });
  if (
    persisted.prd?.status !== "Draft" ||
    persisted.prd.approval ||
    persisted.approvals.length ||
    persisted.modelUsage.length ||
    evaluateCanonicalExportApproval(persisted).allowed
  )
    throw new Error("SYNTHETIC_APPROVAL_INVARIANT");
  return {
    status: "seeded",
    projectId,
    providerCalls: persisted.modelUsage.length,
    approvals: persisted.approvals.length,
    exportAllowed: false,
    existingProjects: before.length,
    retainedSnapshotsUnchanged: true,
    retainedSnapshotsHash: retainedFingerprint(after),
    sourceCount: persisted.sources.length,
    sourceChunkCount: persisted.sources[0]!.chunks.length,
    documentVersion: persisted.prd.version,
    versionCount: persisted.prdVersions.length,
  };
}

async function main() {
  if (!process.argv.includes("--seed")) {
    const project = createSyntheticUiSmokeProject();
    console.log(
      JSON.stringify({
        status: "dry_run",
        projectId: project.metadata.projectId,
        providerCalls: 0,
        databaseWrites: 0,
        approvals: 0,
        exportAllowed: false,
        optIn:
          "Run with --seed and ALLOW_SYNTHETIC_UI_SEED=true to create only this dedicated synthetic project.",
      }),
    );
    return;
  }
  if (process.env.ALLOW_SYNTHETIC_UI_SEED !== "true") {
    console.log(
      JSON.stringify({
        status: "refused",
        code: "SYNTHETIC_SEED_OPT_IN_REQUIRED",
        databaseWrites: 0,
        providerCalls: 0,
      }),
    );
    process.exitCode = 2;
    return;
  }
  console.log(JSON.stringify(await seedSyntheticUiSmokeProject()));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  void main()
    .catch((error: unknown) => {
      const code =
        error &&
        typeof error === "object" &&
        "code" in error &&
        [
          "SYNTHETIC_IDENTIFIER_COLLISION",
          "RETAINED_SNAPSHOTS_CHANGED",
        ].includes(String(error.code))
          ? String(error.code)
          : "SYNTHETIC_UI_SEED_FAILED";
      console.log(JSON.stringify({ status: "failed", code, providerCalls: 0 }));
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
