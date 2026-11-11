import {
  canSignOffRequirements,
  isActorRole,
  type ActorRole,
} from "@/lib/bbva-roles";
import { createHash, randomUUID } from "node:crypto";
import { createDemoProject } from "@/fixtures/demo-project";
import { prepareAnalysisExampleDocument } from "@/fixtures/prepared-analysis-journeys";
import { isPreparedBrdExample } from "@/lib/workflow/prepared-example-identity";
import {
  createSpanishDemoBrd,
  SPANISH_DEMO_CHANNEL_REVISION,
} from "@/fixtures/demo-brd-spanish";
import {
  activeTemplateId,
  artifactLabel,
  downstreamDeliveryEnabled,
  visibleArtifactTitle,
} from "@/lib/product-scope";
import {
  CanonicalProjectSchema,
  type Approval,
  type CanonicalProject,
  type ModelReviewResponse,
  type PRDDocument,
  type ReadinessAnalysis,
  type TargetedRevisionResponse,
  type WorkflowState,
} from "@/lib/schemas";
import {
  calculateQualityReport,
  validateCanonicalProject,
} from "@/lib/validation";
import { configuredBrdReviewer, evaluatePrdApproval } from "./approval-policy";
import { isEligibleForTargetedRevision } from "./revision-policy";
import { transitionWorkflow } from "./state-machine";
import {
  nextDraftVersion,
  approvedVersionFor,
} from "@/lib/workflow/artifact-versions";
import { enrichReadinessIntake } from "@/lib/workflow/intake-discovery";
import {
  hasOpenQuestionsBlockingDraft,
  intakeDraftAllowed,
  openIntakeBlockers,
  refreshIntakeBlockers,
  updateIntakeBlockerState,
} from "@/lib/workflow/intake-blockers";
import {
  demoReadinessInLanguage,
  demoReviewFindingInLanguage,
  deterministicReviewFindingInLanguage,
  operationNarrative,
  type OperationResponseLanguage,
} from "@/lib/workflow/operation-narrative-language";

export const DEMO_ACTIONS = [
  "analyze-readiness",
  "answer-clarification",
  "generate-prd",
  "run-validation",
  "run-review",
  "revise-prd",
  "request-human-review",
  "approve-prd",
  "export",
  "jira-dry-run",
] as const;

export type DemoAction = (typeof DEMO_ACTIONS)[number];

export type DemoActionInput = {
  responseLanguage?: OperationResponseLanguage;
  questionId?: string;
  response?: string;
  disposition?:
    | "Answered"
    | "Deferred"
    | "Not applicable"
    | "Continue with assumption";
  actorId?: string;
  actorDisplayName?: string;
  actorRole?: ActorRole;
  approvalRationale?: string;
  modelActorId?: string;
  modelCallId?: string;
  correlationId?: string;
  readiness?: ReadinessAnalysis;
  prd?: PRDDocument;
  review?: ModelReviewResponse;
  revision?: TargetedRevisionResponse;
};

function nextTimestamp(project: CanonicalProject): string {
  // Decision journal timestamps use the real server clock. Imported/demo
  // version timestamps can be later, so the final array entry is not necessarily
  // the latest workflow date. Preserve ordering against the actual snapshot.
  const lastTime = [
    project.metadata.updatedAt,
    ...(project.prd ? [project.prd.updatedAt] : []),
    ...project.auditEvents.map((event) => event.timestamp),
    ...project.prdVersions.map((version) => version.timestamp),
  ].reduce((latest, value) => Math.max(latest, Date.parse(value)), 0);
  if (!project.metadata.demoMode) {
    return new Date(Math.max(Date.now(), lastTime + 1)).toISOString();
  }
  return new Date(lastTime + 60_000).toISOString();
}

function setState(
  project: CanonicalProject,
  newState: WorkflowState,
  reason: string,
  actorType: "Human" | "System" | "Model" = "System",
  actorId = "demo-system",
  modelCallId: string | null = null,
  correlationId?: string,
): void {
  const runIndex = project.workflowRuns.length - 1;
  const run = project.workflowRuns[runIndex];
  if (!run) throw new Error("A workflow run is required.");
  const timestamp = nextTimestamp(project);
  const result = transitionWorkflow(run, {
    newState,
    timestamp,
    actorType,
    actorId,
    reason,
    relatedArtifactVersion: project.prd?.version ?? null,
    modelCallId,
    correlationId:
      correlationId ??
      `${run.runId}-corr-${String(run.transitions.length + 1).padStart(3, "0")}`,
  });
  project.workflowRuns[runIndex] = result.run;
  project.auditEvents.push(result.auditEvent);
  project.metadata.updatedAt = timestamp;
}

function analyzeReadiness(
  project: CanonicalProject,
  input: DemoActionInput,
): void {
  const responseLanguage =
    input.responseLanguage ?? project.metadata.outputLanguage;
  const readiness =
    input.readiness ??
    (project.metadata.demoMode && !project.readiness
      ? demoReadinessInLanguage(
          createDemoProject().readiness!,
          responseLanguage,
        )
      : null);
  if (readiness) {
    project.readiness = structuredClone(readiness);
    project.readiness.projectId = project.metadata.projectId;
    project.readiness.analyzedAt = nextTimestamp(project);
    for (const question of project.readiness.clarificationQuestions) {
      question.projectId = project.metadata.projectId;
      if (input.readiness) question.status = "Open";
      if (
        input.readiness &&
        (question.questionId === "cq-core-problem" ||
          question.questionId === "cq-scope-boundaries" ||
          question.questionId.startsWith("cq-stakeholder-") ||
          question.questionId.startsWith("cq-source-conflict-") ||
          question.questionId.startsWith("cq-consistency-") ||
          project.stakeholderInputs.some(
            (entry) => `cq-${entry.stakeholderId}` === question.questionId,
          ))
      ) {
        question.questionId = `cq-provider-${createHash("sha256")
          .update(
            `${input.modelCallId ?? project.readiness.analysisId}:${question.questionId}`,
          )
          .digest("hex")
          .slice(0, 40)}`;
      }
    }
    project.clarificationQuestions = structuredClone(
      project.readiness.clarificationQuestions,
    );
  }
  enrichReadinessIntake(project, responseLanguage);
  refreshIntakeBlockers(project, responseLanguage);
  setState(
    project,
    "READINESS_ANALYZED",
    input.readiness
      ? "Completed structured live-model readiness analysis."
      : "Completed deterministic demo readiness analysis.",
    "Model",
    input.modelActorId ?? "mock-model",
    input.modelCallId ?? null,
    input.correlationId,
  );
  if (openIntakeBlockers(project).length > 0) {
    setState(
      project,
      "BLOCKED",
      "Readiness analysis found a Critical blocker.",
      "System",
      "demo-system",
      null,
      input.correlationId,
    );
  } else if (
    project.clarificationQuestions.some(
      (question) => question.status === "Open",
    )
  ) {
    setState(
      project,
      "CLARIFICATION_REQUIRED",
      "Targeted clarification is required before generation.",
      "System",
      "demo-system",
      null,
      input.correlationId,
    );
  } else {
    setState(
      project,
      "READY_TO_GENERATE",
      "Readiness gaps are acknowledged and generation can proceed.",
      "System",
      "demo-system",
      null,
      input.correlationId,
    );
  }
}

function answerClarification(
  project: CanonicalProject,
  input: DemoActionInput,
): void {
  refreshIntakeBlockers(project, input.responseLanguage);
  const question = input.questionId
    ? project.clarificationQuestions.find(
        (candidate) => candidate.questionId === input.questionId,
      )
    : project.clarificationQuestions.find(
        (candidate) => candidate.status === "Open",
      );
  if (!question)
    throw new Error("No matching clarification question was found.");
  if (
    project.prd &&
    project.intakeBlockers.some(
      (blocker) => blocker.questionId === question.questionId,
    )
  )
    throw new Error(
      "Use the specific blocker resolution to record a post-draft decision and renew document reconciliation and quality review.",
    );
  if (question.status !== "Open" && question.status !== "Deferred")
    throw new Error(
      `Clarification ${question.questionId} is already ${question.status}.`,
    );

  const disposition = input.disposition ?? "Continue with assumption";
  const timestamp = nextTimestamp(project);
  const response =
    input.response ??
    ((input.responseLanguage ?? project.metadata.outputLanguage) === "Spanish"
      ? "Continúa con la respuesta humana documentada y mantén visible cualquier información pendiente."
      : "Proceed with the documented human response and keep any remaining gap visible.");
  const existingAnswer = project.clarificationAnswers.find(
    (answer) => answer.questionId === question.questionId,
  );
  const answer = {
    answerId: `answer-${question.questionId}`,
    questionId: question.questionId,
    disposition,
    response,
    answeredBy: input.actorDisplayName ?? "Demo Product Owner",
    answeredAt: timestamp,
  };
  if (existingAnswer) Object.assign(existingAnswer, answer);
  else project.clarificationAnswers.push(answer);
  const stakeholder = project.stakeholderInputs.find(
    (candidate) => candidate.stakeholderId === question.stakeholderId,
  );
  if (stakeholder) {
    stakeholder.inputStatus =
      disposition === "Answered"
        ? "Contributed"
        : disposition === "Not applicable"
          ? "Not required"
          : "Pending";
    stakeholder.response = response;
    stakeholder.updatedAt = timestamp;
  }
  question.status =
    question.purpose === "Contradiction" &&
    disposition !== "Deferred" &&
    disposition !== "Answered" &&
    disposition !== "Not applicable"
      ? "Open"
      : disposition === "Answered" || disposition === "Continue with assumption"
        ? "Answered"
        : disposition;

  if (question.questionId === "cq-retention" && project.prd) {
    const openQuestion = project.prd.openQuestions.find(
      (candidate) => candidate.openQuestionId === "oq-retention",
    );
    if (openQuestion) {
      openQuestion.status = "Answered";
      openQuestion.answer = response;
    }
    const requirement = project.prd.requirements.find(
      (candidate) => candidate.requirementId === "REQ-DAT-002",
    );
    if (requirement && disposition === "Answered") {
      requirement.status = "Confirmed";
      requirement.openQuestions = requirement.openQuestions.filter(
        (id) => id !== "oq-retention",
      );
      requirement.confidenceLabel = "Medium";
    }
  }

  const noOpenQuestions = !project.clarificationQuestions.some(
    (candidate) => candidate.status === "Open",
  );
  const currentState = project.workflowRuns.at(-1)?.state;
  if (
    project.prd &&
    noOpenQuestions &&
    currentState === "CLARIFICATION_REQUIRED"
  ) {
    setState(
      project,
      "READY_TO_GENERATE",
      "All readiness questions were answered or explicitly deferred.",
      "Human",
      input.actorId ?? "demo-product-owner",
    );
  }
  updateIntakeBlockerState(
    project,
    input.actorId ?? "local-product-owner",
    input.correlationId ?? `corr-${randomUUID()}`,
    input.responseLanguage,
  );
}

function rebaseDemoPrdSources(
  project: CanonicalProject,
  prd: PRDDocument,
): void {
  if (isPreparedBrdExample(project)) {
    // A prepared example can start another version with rebased or removed
    // sources. Retain only exact, unambiguous literal matches in this cycle.
    for (const artifact of [
      ...prd.sections,
      ...prd.objectives,
      ...prd.userJourneys,
      ...prd.dependencies,
      ...prd.decisions,
      ...prd.requirements,
    ]) {
      artifact.sourceReferences = artifact.sourceReferences.flatMap(
        (reference) => {
          if (!reference.shortEvidenceSnippet.trim()) return [];
          const matches = project.sources
            .filter((source) => source.included)
            .flatMap((source) =>
              source.chunks
                .filter(
                  (chunk) =>
                    chunk.text.includes(reference.shortEvidenceSnippet) &&
                    (!reference.sectionHeading ||
                      chunk.sectionHeading === reference.sectionHeading),
                )
                .map((chunk) => ({ source, chunk })),
            );
          const exact = matches.find(
            ({ source, chunk }) =>
              source.documentId === reference.documentId &&
              chunk.chunkId === reference.chunkId,
          );
          const match =
            exact ?? (matches.length === 1 ? matches[0] : undefined);
          return match
            ? [
                {
                  ...reference,
                  documentId: match.source.documentId,
                  chunkId: match.chunk.chunkId,
                  pageNumber: match.chunk.pageNumber,
                  sectionHeading: match.chunk.sectionHeading,
                  sourceAuthority: match.source.authority,
                },
              ]
            : [];
        },
      );
    }
    for (const requirement of prd.requirements)
      if (!requirement.sourceReferences.length) requirement.inference = true;
    prd.sourceAppendix = project.sources
      .filter((source) => source.included)
      .map((source) => source.documentId);
    return;
  }
  const source = project.sources.find(
    (candidate) => candidate.included && candidate.chunks.length > 0,
  );
  const chunk = source?.chunks[0];
  const reference =
    source && chunk
      ? {
          documentId: source.documentId,
          chunkId: chunk.chunkId,
          pageNumber: chunk.pageNumber,
          sectionHeading: chunk.sectionHeading,
          shortEvidenceSnippet: chunk.text.trim().slice(0, 200),
          sourceAuthority: source.authority,
        }
      : null;
  const citedArtifacts = [
    ...prd.sections,
    ...prd.objectives,
    ...prd.userJourneys,
    ...prd.dependencies,
    ...prd.decisions,
    ...prd.requirements,
  ];
  for (const artifact of citedArtifacts) {
    artifact.sourceReferences = reference ? [structuredClone(reference)] : [];
  }
  if (!reference) {
    for (const requirement of prd.requirements) requirement.inference = true;
  }
  prd.sourceAppendix = project.sources
    .filter((candidate) => candidate.included)
    .map((candidate) => candidate.documentId);
}

function generatePrd(project: CanonicalProject, input: DemoActionInput): void {
  refreshIntakeBlockers(project, input.responseLanguage);
  if (!project.prd && hasOpenQuestionsBlockingDraft(project))
    throw new Error(
      "Resolve or explicitly defer the open intake questions before drafting.",
    );
  if (!project.prd && !intakeDraftAllowed(project))
    throw new Error(
      "Resolve each Critical intake blocker or explicitly authorize drafting with those blockers still visible.",
    );
  const seededDemoPrd =
    !input.prd && !project.prd && project.metadata.demoMode
      ? project.metadata.outputLanguage === "Spanish"
        ? createSpanishDemoBrd()
        : createDemoProject().prd
      : null;
  if (input.prd) project.prd = structuredClone(input.prd);
  else if (seededDemoPrd)
    project.prd = isPreparedBrdExample(project)
      ? prepareAnalysisExampleDocument(seededDemoPrd, project.sources)
      : structuredClone(seededDemoPrd);
  if (!project.prd)
    throw new Error("The deterministic demo PRD fixture is unavailable.");
  if (input.prd || seededDemoPrd) {
    project.prd.version = nextDraftVersion(project);
    project.prd.documentId =
      project.prdVersions.at(-1)?.snapshot.documentId ?? project.prd.documentId;
    project.prd.language = project.metadata.outputLanguage;
    project.prd.status = "Draft";
    project.prd.approval = null;
  }
  project.prd.projectId = project.metadata.projectId;
  project.prd.title = visibleArtifactTitle(project.prd.title);
  project.prd.templateId = activeTemplateId;
  if (!downstreamDeliveryEnabled && !input.prd) {
    project.prd.promptVersion = "brd-authoring-v3";
  }
  if (!input.prd && project.metadata.demoMode) {
    rebaseDemoPrdSources(project, project.prd);
    project.prd.updatedAt = nextTimestamp(project);
  }
  setState(
    project,
    "GENERATING",
    "Started structured PRD generation.",
    "System",
    "demo-system",
    null,
    input.correlationId,
  );
  setState(
    project,
    "GENERATED",
    input.prd
      ? "Validated and saved the live-model canonical PRD draft."
      : "Validated and saved canonical PRD version 0.1.",
    "Model",
    input.modelActorId ?? "mock-model",
    input.modelCallId ?? null,
    input.correlationId,
  );
  if (input.prd || seededDemoPrd) {
    project.prdVersions.push({
      versionId: input.prd
        ? `prd-version-${project.prd.version}-${input.modelCallId ?? "live"}`
        : `prd-version-${project.prd.version}-${project.workflowRuns.at(-1)?.runId ?? "demo"}`,
      projectId: project.metadata.projectId,
      version: project.prd.version,
      timestamp: project.prd.updatedAt,
      actor: input.prd
        ? (input.modelActorId ?? "OpenAIModelProvider")
        : "MockModelProvider",
      changeReason: operationNarrative(
        input.prd
          ? "Initial structured live-model PRD draft"
          : "Initial deterministic demo generation",
        input.responseLanguage ?? project.metadata.outputLanguage,
      ),
      promptVersion: project.prd.promptVersion,
      model: input.prd ? (input.modelActorId ?? null) : "mock-specbuilder-v1",
      relatedRunId: project.workflowRuns.at(-1)?.runId ?? "run-live",
      previousVersionId: project.prdVersions.at(-1)?.versionId ?? null,
      snapshot: structuredClone(project.prd),
    });
  }
}

function runValidation(
  project: CanonicalProject,
  input: DemoActionInput = {},
): void {
  setState(
    project,
    "DETERMINISTIC_VALIDATION",
    "Ran deterministic trust-boundary validation.",
    "System",
    "demo-system",
    null,
    input.correlationId,
  );
  const findings = validateCanonicalProject(project).map((finding) =>
    deterministicReviewFindingInLanguage(
      finding,
      input.responseLanguage ?? project.metadata.outputLanguage,
    ),
  );
  const existing = new Set(
    project.reviewFindings.map((finding) => finding.findingId),
  );
  project.reviewFindings.push(
    ...findings.filter((finding) => !existing.has(finding.findingId)),
  );
  project.qualityReport = calculateQualityReport(
    project,
    project.reviewFindings,
  );
}

function runReview(project: CanonicalProject, input: DemoActionInput): void {
  if (input.review) {
    project.reviewFindings = [
      ...project.reviewFindings.filter(
        (finding) => finding.source !== "Model review",
      ),
      ...structuredClone(input.review.findings),
    ];
    project.qualityReport = calculateQualityReport(
      project,
      project.reviewFindings,
    );
  } else if (
    project.metadata.demoMode &&
    !project.reviewFindings.some((finding) => finding.source === "Model review")
  ) {
    const seededFindings = createDemoProject().reviewFindings.filter(
      (finding) =>
        finding.findingId === "finding-weak-ac" ||
        finding.findingId === "finding-retention-conflict",
    );
    project.reviewFindings.push(
      ...seededFindings.map((finding) =>
        demoReviewFindingInLanguage(
          finding,
          input.responseLanguage ?? project.metadata.outputLanguage,
        ),
      ),
    );
    project.qualityReport = calculateQualityReport(
      project,
      project.reviewFindings,
    );
  }
  setState(
    project,
    "MODEL_REVIEW",
    input.review
      ? "Completed independent structured live-model review."
      : "Completed independent review using the deterministic mock reviewer.",
    "Model",
    input.modelActorId ?? "mock-review-model",
    input.modelCallId ?? null,
    input.correlationId,
  );
  const fixable = project.reviewFindings.some(isEligibleForTargetedRevision);
  setState(
    project,
    fixable ? "REVISION_REQUIRED" : "HUMAN_REVIEW",
    fixable
      ? "Targeted revision can address one or more findings."
      : "No automatic revision is required.",
    "System",
    "demo-system",
    null,
    input.correlationId,
  );
}

function revisePrd(project: CanonicalProject, input: DemoActionInput): void {
  if (!project.prd) throw new Error("A PRD is required for revision.");
  const run = project.workflowRuns.at(-1);
  if (!run) throw new Error("A workflow run is required.");
  if (run.revisionCount >= 2) {
    for (const finding of project.reviewFindings) {
      if (isEligibleForTargetedRevision(finding)) {
        finding.humanJudgmentRequired = true;
      }
    }
    setState(
      project,
      "HUMAN_REVIEW",
      "The two-pass AI revision limit was reached. Remaining items were escalated for an explicit human decision.",
      "System",
      "demo-system",
      null,
      input.correlationId,
    );
    project.qualityReport = calculateQualityReport(
      project,
      project.reviewFindings,
    );
    return;
  }
  if (input.revision) {
    const previousPrd = project.prd;
    const previousVersion = Number(
      previousPrd.version.replace("-approved", ""),
    );
    setState(
      project,
      "REVISING",
      "Applied a targeted structured live-model revision.",
      "Model",
      input.modelActorId ?? "openai-model",
      input.modelCallId ?? null,
      input.correlationId,
    );
    project.prd = structuredClone(input.revision.revisedPrd);
    project.prd.documentId = previousPrd.documentId;
    project.prd.projectId = project.metadata.projectId;
    project.prd.version = (
      Number.isFinite(previousVersion) ? previousVersion + 0.1 : 0.2
    ).toFixed(1);
    project.prd.status = "Human review required";
    project.prd.approval = null;
    project.prd.updatedAt = nextTimestamp(project);
    for (const requirement of project.prd.requirements) {
      requirement.humanApprovalStatus = "Not approved";
    }
    for (const section of project.prd.sections) {
      if (section.status === "Approved") section.status = "Complete";
    }
    const existingChanges = new Set(
      project.prd.changeLog.map((change) => change.changeId),
    );
    project.prd.changeLog.push(
      ...structuredClone(input.revision.changes).filter(
        (change) => !existingChanges.has(change.changeId),
      ),
    );
    const addressed = new Set(
      input.revision.changes.flatMap((change) => change.findingIdsAddressed),
    );
    const unresolved = new Set(input.revision.unresolvedFindingIds);
    for (const finding of project.reviewFindings) {
      if (
        addressed.has(finding.findingId) &&
        !unresolved.has(finding.findingId) &&
        !finding.humanJudgmentRequired
      ) {
        finding.status = "Resolved";
      }
    }
    const deterministicFindings = validateCanonicalProject(project).map(
      (finding) =>
        deterministicReviewFindingInLanguage(
          finding,
          input.responseLanguage ?? project.metadata.outputLanguage,
        ),
    );
    project.reviewFindings = [
      ...project.reviewFindings.filter(
        (finding) => finding.source !== "Deterministic",
      ),
      ...deterministicFindings,
    ];
    for (const finding of project.reviewFindings) {
      if (isEligibleForTargetedRevision(finding)) {
        finding.humanJudgmentRequired = true;
      }
    }
    const revisedRun = project.workflowRuns.at(-1);
    if (!revisedRun)
      throw new Error("A workflow run is required after revision.");
    revisedRun.revisionCount += 1;
    project.prdVersions.push({
      versionId: `prd-version-${project.prd.version}-${input.modelCallId ?? "live"}`,
      projectId: project.metadata.projectId,
      version: project.prd.version,
      timestamp: project.prd.updatedAt,
      actor: input.modelActorId ?? "OpenAIModelProvider",
      changeReason: operationNarrative(
        "Targeted structured live-model revision",
        input.responseLanguage ?? project.metadata.outputLanguage,
      ),
      promptVersion: project.prd.promptVersion,
      model: input.modelActorId ?? null,
      relatedRunId: revisedRun.runId,
      previousVersionId: project.prdVersions.at(-1)?.versionId ?? null,
      snapshot: structuredClone(project.prd),
    });
    setState(
      project,
      "FINAL_VALIDATION",
      "Re-ran deterministic checks after the live-model revision.",
      "System",
      "demo-system",
      null,
      input.correlationId,
    );
    project.qualityReport = calculateQualityReport(
      project,
      project.reviewFindings,
    );
    const remainingFixable = project.reviewFindings.some(
      isEligibleForTargetedRevision,
    );
    setState(
      project,
      remainingFixable ? "REVISION_REQUIRED" : "HUMAN_REVIEW",
      remainingFixable
        ? "One or more safe AI remediations remain available."
        : "Automatic checks are complete; human review and approval are required.",
      "System",
      "demo-system",
      null,
      input.correlationId,
    );
    return;
  }
  setState(
    project,
    "REVISING",
    "Applied a targeted revision to the pilot-channel acceptance criterion.",
    "Model",
    "mock-model",
  );
  const criterion = project.prd.requirements
    .find((requirement) => requirement.requirementId === "REQ-FUN-003")
    ?.acceptanceCriteria.find(
      (candidate) => candidate.criterionId === "AC-FUN-003-01",
    );
  if (criterion) {
    const before = criterion.statement;
    const revision =
      project.prd.language === "Spanish"
        ? SPANISH_DEMO_CHANNEL_REVISION
        : {
            statement:
              "Given an authenticated eligible applicant with an existing dossier, when the applicant resumes through the mobile app or Web PyME, then the same dossier_id and current document statuses are returned without requesting an eligible verified document again.",
            given:
              "An authenticated eligible applicant with an existing dossier",
            when: "The applicant resumes through the mobile app or Web PyME",
            then: "The same dossier_id and document statuses are returned without a duplicate eligible upload",
            reason:
              "Make the acceptance criterion observable and testable without expanding channel scope.",
          };
    criterion.statement = revision.statement;
    criterion.given = revision.given;
    criterion.when = revision.when;
    criterion.then = revision.then;
    criterion.reviewStatus = "Reviewed";
    project.prd.changeLog.push({
      changeId: "change-weak-ac-001",
      before,
      after: criterion.statement,
      reason: operationNarrative(
        revision.reason,
        input.responseLanguage ?? project.metadata.outputLanguage,
      ),
      findingIdsAddressed: ["finding-weak-ac"],
      requirementIdMapping: { "REQ-FUN-003": ["REQ-FUN-003"] },
    });
  }
  const finding = project.reviewFindings.find(
    (candidate) => candidate.findingId === "finding-weak-ac",
  );
  if (finding) finding.status = "Resolved";
  project.prd.version = nextDraftVersion(project);
  project.prd.updatedAt = nextTimestamp(project);
  const revisedRun = project.workflowRuns.at(-1);
  if (!revisedRun)
    throw new Error("A workflow run is required after revision.");
  revisedRun.revisionCount += 1;
  project.prdVersions.push({
    versionId: `prd-version-${project.prd.version}-${project.metadata.projectId}`,
    projectId: project.metadata.projectId,
    version: project.prd.version,
    timestamp: project.prd.updatedAt,
    actor: "MockModelProvider",
    changeReason: operationNarrative(
      "Targeted acceptance-criteria revision",
      input.responseLanguage ?? project.metadata.outputLanguage,
    ),
    promptVersion: "targeted-revision-v1",
    model: "mock-specbuilder-v1",
    relatedRunId: revisedRun.runId,
    previousVersionId: project.prdVersions.at(-1)?.versionId ?? null,
    snapshot: structuredClone(project.prd),
  });
  setState(
    project,
    "FINAL_VALIDATION",
    "Re-ran deterministic checks after targeted revision.",
  );
  project.qualityReport = calculateQualityReport(
    project,
    project.reviewFindings,
  );
  const remainingFixable = project.reviewFindings.some(
    isEligibleForTargetedRevision,
  );
  setState(
    project,
    remainingFixable ? "REVISION_REQUIRED" : "HUMAN_REVIEW",
    remainingFixable
      ? "One or more safe AI remediations remain available."
      : "Automatic checks are complete; human review and approval are required.",
  );
}

function requestHumanReview(
  project: CanonicalProject,
  input: DemoActionInput,
): void {
  setState(
    project,
    "HUMAN_REVIEW",
    "A human reviewer must resolve or accept remaining judgment calls.",
    "System",
    "demo-system",
    null,
    input.correlationId,
  );
}

function approvePrd(project: CanonicalProject, input: DemoActionInput): void {
  if (!project.prd) throw new Error("A PRD is required for approval.");
  const actorRole =
    input.actorRole ??
    (isActorRole(input.actorDisplayName)
      ? input.actorDisplayName
      : downstreamDeliveryEnabled
        ? "Product Owner"
        : "App Owner");
  if (!canSignOffRequirements(actorRole))
    throw Object.assign(
      new Error(
        "This role cannot approve requirements. Select App Owner or Product Owner.",
      ),
      { code: "FORBIDDEN" },
    );
  const criticalValidation = validateCanonicalProject(project).filter(
    (finding) => finding.severity === "Critical" && finding.status === "Open",
  );
  if (criticalValidation.length) {
    throw new Error(
      `Approval is waiting on ${criticalValidation.length} required ${artifactLabel} check${criticalValidation.length === 1 ? "" : "s"}. Use the Quality review actions to resolve them before sign-off.`,
    );
  }
  const decision = evaluatePrdApproval(project);
  if (!decision.allowed) throw new Error(decision.reasons.join(" "));
  const timestamp = nextTimestamp(project);
  const configuredReviewer = configuredBrdReviewer(project);
  const actorDisplayName =
    input.actorDisplayName ??
    (!downstreamDeliveryEnabled ? configuredReviewer : undefined) ??
    "Demo Product Owner";
  const approvedVersion = approvedVersionFor(project.prd.version);
  const approval: Approval = {
    approvalId: project.metadata.demoMode
      ? `approval-prd-${project.metadata.projectId}-${approvedVersion}`
      : `approval-prd-${randomUUID()}`,
    projectId: project.metadata.projectId,
    artifactType: "PRD",
    artifactId: project.prd.documentId,
    status: "Approved",
    actorType: "Human",
    actorId:
      input.actorId ??
      actorDisplayName.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
    actorDisplayName,
    persona: actorRole,
    rationale:
      input.approvalRationale ??
      `The named reviewer confirmed the ${artifactLabel} meets the Domain Quality Guide, is grounded in identified authoritative sources, and retains visible owner decisions.`,
    approvedAt: timestamp,
  };
  project.approvals.push(approval);
  project.prd.approval = approval;
  project.prd.status = "Approved";
  project.prd.version = approvedVersion;
  project.prd.updatedAt = timestamp;
  for (const section of project.prd.sections) {
    if (section.content.trim()) section.status = "Approved";
  }
  for (const requirement of project.prd.requirements) {
    if (requirement.status !== "Rejected") {
      requirement.status = "Confirmed";
      requirement.reviewStatus = "Reviewed";
      requirement.humanApprovalStatus = "Approved";
      for (const criterion of requirement.acceptanceCriteria) {
        criterion.reviewStatus = "Reviewed";
      }
    }
  }
  for (const finding of project.reviewFindings) {
    if (finding.status === "Open") finding.status = "Accepted";
  }
  for (const item of project.jiraWorkItems) {
    const requirements = item.sourceRequirementIds.map((id) =>
      project.prd?.requirements.find(
        (requirement) => requirement.requirementId === id,
      ),
    );
    if (
      requirements.every(
        (requirement) => requirement?.humanApprovalStatus === "Approved",
      )
    ) {
      item.humanApprovalStatus = "Approved";
    }
  }
  project.qualityReport = calculateQualityReport(
    project,
    project.reviewFindings,
  );
  project.prdVersions.push({
    versionId: project.metadata.demoMode
      ? `prd-version-${approvedVersion}-${project.metadata.projectId}`
      : `prd-version-approved-${randomUUID()}`,
    projectId: project.metadata.projectId,
    version: approvedVersion,
    timestamp,
    actor: approval.actorDisplayName,
    changeReason: approval.rationale,
    promptVersion: null,
    model: null,
    relatedRunId: project.workflowRuns.at(-1)?.runId ?? "run-demo-001",
    previousVersionId: project.prdVersions.at(-1)?.versionId ?? null,
    snapshot: structuredClone(project.prd),
  });
  setState(
    project,
    "APPROVED",
    `${approval.actorDisplayName} explicitly signed off ${artifactLabel} version ${approvedVersion}.`,
    "Human",
    approval.actorId,
    null,
    input.correlationId,
  );
}

function markExported(project: CanonicalProject): void {
  setState(
    project,
    "EXPORTED",
    "Generated exports from the approved canonical PRD.",
    "Human",
    "demo-business-analyst",
  );
}

function markJiraDryRun(project: CanonicalProject): void {
  if (project.workflowRuns.at(-1)?.state === "JIRA_DRY_RUN") return;
  const jiraBlockers = validateCanonicalProject(project).filter(
    (finding) =>
      finding.severity === "Critical" && finding.category === "Jira structure",
  );
  if (jiraBlockers.length) {
    throw new Error(
      `Jira dry run failed: ${jiraBlockers
        .map((finding) => finding.explanation)
        .join(" ")}`,
    );
  }
  if (project.workflowRuns.at(-1)?.state === "APPROVED") markExported(project);
  for (const item of project.jiraWorkItems)
    item.publicationStatus = "Dry run valid";
  setState(
    project,
    "JIRA_DRY_RUN",
    "Validated parent-first Jira payload without an external write.",
  );
}

export function runDemoAction(
  current: CanonicalProject,
  action: DemoAction,
  input: DemoActionInput = {},
): CanonicalProject {
  const project = CanonicalProjectSchema.parse(structuredClone(current));
  switch (action) {
    case "analyze-readiness":
      analyzeReadiness(project, input);
      break;
    case "answer-clarification":
      answerClarification(project, input);
      break;
    case "generate-prd":
      generatePrd(project, input);
      break;
    case "run-validation":
      runValidation(project, input);
      break;
    case "run-review":
      runReview(project, input);
      break;
    case "revise-prd":
      revisePrd(project, input);
      break;
    case "request-human-review":
      requestHumanReview(project, input);
      break;
    case "approve-prd":
      approvePrd(project, input);
      break;
    case "export":
      markExported(project);
      break;
    case "jira-dry-run":
      markJiraDryRun(project);
      break;
  }
  return CanonicalProjectSchema.parse(project);
}
