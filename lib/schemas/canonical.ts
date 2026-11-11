import { z } from "zod";
import { ACTOR_ROLES, STORED_ROLES } from "@/lib/bbva-roles";

const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/, "Use a stable, URL-safe identifier");
const text = z.string().trim().min(1);
const isoDateTime = z.string().datetime({ offset: true });
const nullableText = z.string().trim().min(1).nullable();

export const OutputLanguageSchema = z.enum(["English", "Spanish"]);
export const SourceAuthoritySchema = z.enum([
  "Authoritative",
  "Supporting",
  "Historical example only",
  "Unverified",
]);
export const SourceTypeSchema = z.enum([
  "Business input",
  "Policy",
  "Regulatory guidance",
  "Architecture standard",
  "Source code",
  "Security standard",
  "Data standard",
  "Historical example",
  "Existing Jira item",
  "Workshop note",
  "Other",
]);
export const RequirementCategorySchema = z.enum([
  "Functional",
  "Non-functional",
  "Data",
  "Integration",
  "Security",
  "Privacy",
  "Regulatory or control",
  "Operational",
  "Observability",
  "Accessibility",
]);
export const PrioritySchema = z.enum(["Critical", "High", "Medium", "Low"]);
export const ClarificationTargetRoleSchema = z.enum(STORED_ROLES);
export const ActorRoleSchema = z.enum(ACTOR_ROLES);
export const ConfidenceSchema = z.enum(["High", "Medium", "Low"]);
export const FindingSeveritySchema = z.enum([
  "Critical",
  "High",
  "Medium",
  "Low",
]);
export const HumanApprovalStatusSchema = z.enum([
  "Not approved",
  "Partially approved",
  "Approved",
  "Rejected",
]);
export const WorkflowStateSchema = z.enum([
  "DRAFT_INTAKE",
  "SOURCES_INGESTED",
  "READINESS_ANALYZED",
  "CLARIFICATION_REQUIRED",
  "READY_TO_GENERATE",
  "GENERATING",
  "GENERATED",
  "DETERMINISTIC_VALIDATION",
  "MODEL_REVIEW",
  "REVISION_REQUIRED",
  "REVISING",
  "FINAL_VALIDATION",
  "HUMAN_REVIEW",
  "APPROVED",
  "EXPORTED",
  "JIRA_DRY_RUN",
  "JIRA_PUBLISHED",
  "BLOCKED",
  "FAILED",
]);

export const ProjectMetadataSchema = z
  .object({
    projectId: id,
    name: text.max(200),
    product: text.max(200),
    businessDomain: text.max(200),
    businessOwner: text.max(200),
    productOwner: text.max(200),
    targetAudience: z.array(text.max(200)).min(1),
    targetRelease: nullableText,
    outputLanguage: OutputLanguageSchema,
    prdTemplateId: id,
    technologyProfileId: id,
    jiraProjectKey: z
      .string()
      .trim()
      .regex(/^[A-Z][A-Z0-9_]{1,19}$/)
      .nullable(),
    jiraHierarchyPreference: z.enum(["Epic > Story", "Epic > Story > Subtask"]),
    riskClassification: z.enum(["Low", "Moderate", "High", "Critical"]),
    notes: z.string().max(4_000),
    scopeNotes: z.string().trim().max(4_000).default(""),
    demoMode: z.boolean(),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
  .strict();

export const SourceChunkSchema = z
  .object({
    chunkId: id,
    documentId: id,
    ordinal: z.number().int().nonnegative(),
    text,
    shortPreview: z.string().max(280),
    pageNumber: z.number().int().positive().nullable(),
    sectionHeading: nullableText,
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

export const SourceDocumentSchema = z
  .object({
    documentId: id,
    projectId: id,
    filename: text.max(255),
    mimeType: text.max(150),
    extension: z.enum(["txt", "py", "md", "pdf", "docx", "csv", "paste"]),
    sizeBytes: z.number().int().nonnegative(),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    preview: z.string().max(280),
    sourceType: SourceTypeSchema,
    authority: SourceAuthoritySchema,
    included: z.boolean(),
    extractionStatus: z.enum([
      "Pending",
      "Extracted",
      "Needs manual text",
      "Rejected",
    ]),
    warnings: z.array(z.string().max(500)),
    chunks: z.array(SourceChunkSchema),
    createdAt: isoDateTime,
  })
  .strict();

export const SourceReferenceSchema = z
  .object({
    documentId: id,
    chunkId: id,
    pageNumber: z.number().int().positive().nullable(),
    sectionHeading: nullableText,
    shortEvidenceSnippet: text.max(500),
    sourceAuthority: SourceAuthoritySchema,
  })
  .strict();

export const ClarificationSuggestionSchema = z
  .object({
    suggestion: text.min(20).max(4_000),
    basis: z.enum(["Source-backed", "Proposed assumption"]),
    rationale: text.min(10).max(600),
    sourceReferences: z.array(SourceReferenceSchema),
  })
  .strict();

export const ClarificationQuestionSchema = z
  .object({
    questionId: id,
    projectId: id,
    question: text.max(1_000),
    priority: PrioritySchema,
    affectedSection: text.max(200),
    affectedRequirementId: id.nullable(),
    targetRole: ClarificationTargetRoleSchema.default("Product Owner"),
    purpose: z
      .enum([
        "Source gap",
        "Problem challenge",
        "Scope",
        "Stakeholder input",
        "Contradiction",
      ])
      .default("Source gap"),
    stakeholderId: id.nullable().default(null),
    sourceReferences: z.array(SourceReferenceSchema).default([]),
    rationale: text.max(1_000),
    status: z.enum(["Open", "Answered", "Deferred", "Not applicable"]),
  })
  .strict();

export const ClarificationAnswerSchema = z
  .object({
    answerId: id,
    questionId: id,
    disposition: z.enum([
      "Answered",
      "Deferred",
      "Not applicable",
      "Continue with assumption",
    ]),
    response: z.string().trim().max(4_000),
    answeredBy: text.max(200),
    answeredAt: isoDateTime,
  })
  .strict();

export const IntakeBlockerResolutionSchema = z
  .object({
    resolutionId: id,
    response: text.min(10).max(4_000),
    evidence: text.min(10).max(4_000),
    sourceReferences: z.array(SourceReferenceSchema).max(50),
    actorId: text.max(160),
    actorDisplayName: text.max(200),
    resolvedAt: isoDateTime,
    inputFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    artifactVersion: z
      .string()
      .regex(/^\d+\.\d+(?:-approved)?$/)
      .nullable()
      .default(null),
  })
  .strict();

/** Server-owned intake decisions; model reports cannot resolve these records. */
export const IntakeBlockerSchema = z
  .object({
    blockerId: id,
    projectId: id,
    runId: id,
    origin: z.enum(["Readiness", "Consistency"]),
    description: text.max(2_000),
    questionId: id,
    targetRole: ClarificationTargetRoleSchema,
    sourceReferences: z.array(SourceReferenceSchema).max(50),
    status: z.enum(["Open", "Resolved"]),
    inputFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    resolutions: z.array(IntakeBlockerResolutionSchema),
  })
  .strict()
  .refine(
    (record) => record.status !== "Resolved" || record.resolutions.length > 0,
    {
      path: ["resolutions"],
      message: "A resolved blocker requires a human decision.",
    },
  );

export const IntakeDraftOverrideSchema = z
  .object({
    overrideId: id,
    blockerIds: z.array(id).min(1),
    rationale: text.min(10).max(4_000),
    actorId: text.max(160),
    actorDisplayName: text.max(200),
    createdAt: isoDateTime,
    inputFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

export const StakeholderInputSchema = z
  .object({
    stakeholderId: id,
    name: text.max(200),
    targetRole: ClarificationTargetRoleSchema,
    inputStatus: z.enum(["Pending", "Contributed", "Not required"]),
    response: z.string().trim().max(4_000),
    updatedAt: isoDateTime,
  })
  .strict();

export const DraftFeedbackSchema = z
  .object({
    feedbackId: id,
    versionId: id,
    sectionId: id.nullable(),
    rating: z.enum(["Helpful", "Needs improvement"]),
    comment: z.string().trim().max(2_000),
    actorDisplayName: text.max(200),
    createdAt: isoDateTime,
  })
  .strict();

export const AcceptanceCriterionSchema = z
  .object({
    criterionId: id,
    statement: text.max(2_000),
    given: nullableText,
    when: nullableText,
    then: nullableText,
    reviewStatus: z.enum(["Draft", "Needs review", "Reviewed"]),
  })
  .strict();

export const ObjectiveSchema = z
  .object({
    objectiveId: id,
    statement: text.max(2_000),
    successMeasure: nullableText,
    sourceReferences: z.array(SourceReferenceSchema),
  })
  .strict();

export const StakeholderSchema = z
  .object({
    stakeholderId: id,
    name: text.max(200),
    role: text.max(200),
    responsibilities: z.array(text.max(500)),
    decisionAuthority: nullableText,
  })
  .strict();

export const UserJourneySchema = z
  .object({
    journeyId: id,
    name: text.max(200),
    actor: text.max(200),
    trigger: text.max(500),
    steps: z.array(text.max(1_000)).min(1),
    outcome: text.max(1_000),
    sourceReferences: z.array(SourceReferenceSchema),
  })
  .strict();

export const DependencySchema = z
  .object({
    dependencyId: id,
    title: text.max(300),
    description: text.max(2_000),
    owner: nullableText,
    status: z.enum(["Open", "In progress", "Resolved", "Accepted risk"]),
    sourceReferences: z.array(SourceReferenceSchema),
  })
  .strict();

export const RiskSchema = z
  .object({
    riskId: id,
    title: text.max(300),
    description: text.max(2_000),
    likelihood: z.enum(["Low", "Medium", "High"]),
    impact: z.enum(["Low", "Medium", "High", "Critical"]),
    mitigation: text.max(2_000),
    status: z.enum(["Open", "Mitigated", "Accepted", "Closed"]),
    owner: nullableText,
  })
  .strict();

export const OpenQuestionSchema = z
  .object({
    openQuestionId: id,
    question: text.max(1_000),
    owner: nullableText,
    dueDate: z.string().date().nullable(),
    status: z.enum(["Open", "Answered", "Deferred", "Not applicable"]),
    answer: nullableText,
    affectedRequirementIds: z.array(id),
  })
  .strict();

export const DecisionSchema = z
  .object({
    decisionId: id,
    title: text.max(300),
    decision: text.max(2_000),
    rationale: text.max(2_000),
    status: z.enum(["Proposed", "Approved", "Rejected", "Superseded"]),
    decidedBy: nullableText,
    decidedAt: isoDateTime.nullable(),
    sourceReferences: z.array(SourceReferenceSchema),
  })
  .strict();

export const RequirementSchema = z
  .object({
    requirementId: z.string().regex(/^REQ-[A-Z]{2,4}-\d{3}$/),
    category: RequirementCategorySchema,
    title: text.max(300),
    requirementStatement: text.max(2_000),
    rationale: text.max(2_000),
    priority: PrioritySchema,
    status: z.enum(["Proposed", "Confirmed", "Unresolved", "Rejected"]),
    owner: nullableText,
    sourceReferences: z.array(SourceReferenceSchema),
    inference: z.boolean(),
    confidenceLabel: ConfidenceSchema,
    acceptanceCriteria: z.array(AcceptanceCriterionSchema),
    dependencies: z.array(id),
    relatedRisks: z.array(id),
    openQuestions: z.array(id),
    proposedJiraGrouping: text.max(200),
    reviewStatus: z.enum(["Draft", "Needs review", "Reviewed"]),
    humanApprovalStatus: HumanApprovalStatusSchema,
  })
  .strict();

export const PRDSectionSchema = z
  .object({
    sectionId: id,
    title: text.max(200),
    order: z.number().int().nonnegative(),
    requirementLevel: z.enum(["Required", "Recommended", "Optional"]),
    status: z.enum(["Empty", "Draft", "Complete", "Approved"]),
    content: z.string().max(30_000),
    requirementIds: z.array(id),
    sourceReferences: z.array(SourceReferenceSchema),
  })
  .strict();

export const ApprovalSchema = z
  .object({
    approvalId: id,
    projectId: id,
    artifactType: z.enum([
      "Section",
      "PRD",
      "Jira publication",
      "Blocker override",
    ]),
    artifactId: id,
    status: z.enum(["Approved", "Rejected", "Overridden"]),
    actorType: z.literal("Human"),
    actorId: id,
    actorDisplayName: text.max(200),
    persona: ActorRoleSchema,
    rationale: z.string().trim().max(4_000),
    approvedAt: isoDateTime,
  })
  .strict();

export const ChangeRecordSchema = z
  .object({
    changeId: id,
    before: z.string().max(20_000),
    after: z.string().max(20_000),
    reason: text.max(2_000),
    findingIdsAddressed: z.array(id),
    requirementIdMapping: z.record(z.string(), z.array(z.string())),
  })
  .strict();

export const PRDDocumentSchema = z
  .object({
    documentId: id,
    projectId: id,
    title: text.max(300),
    version: z.string().regex(/^\d+\.\d+(?:-approved)?$/),
    status: z.enum(["Draft", "Human review required", "Approved", "Blocked"]),
    language: OutputLanguageSchema,
    templateId: id,
    promptVersion: id,
    generatedBy: text.max(200),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
    sections: z.array(PRDSectionSchema).min(1),
    objectives: z.array(ObjectiveSchema),
    stakeholders: z.array(StakeholderSchema),
    userJourneys: z.array(UserJourneySchema),
    requirements: z.array(RequirementSchema),
    dependencies: z.array(DependencySchema),
    risks: z.array(RiskSchema),
    openQuestions: z.array(OpenQuestionSchema),
    decisions: z.array(DecisionSchema),
    sourceAppendix: z.array(id),
    changeLog: z.array(ChangeRecordSchema),
    approval: ApprovalSchema.nullable(),
  })
  .strict();

export const ReviewFindingSchema = z
  .object({
    findingId: id,
    severity: FindingSeveritySchema,
    category: text.max(200),
    affectedSection: nullableText,
    affectedRequirementIds: z.array(id),
    explanation: text.max(4_000),
    evidence: z.array(text.max(1_000)),
    proposedRemediation: text.max(4_000),
    humanJudgmentRequired: z.boolean(),
    source: z.enum(["Deterministic", "Model review", "Human review"]),
    status: z.enum(["Open", "Accepted", "Resolved", "Rejected", "Overridden"]),
  })
  .strict();

export const JiraWorkItemSchema = z
  .object({
    externalId: id,
    workType: z.enum(["Epic", "Story", "Task", "Subtask"]),
    parentExternalId: id.nullable(),
    summary: text.max(255),
    description: text.max(30_000),
    priority: PrioritySchema,
    labels: z.array(z.string().trim().min(1).max(255)),
    component: nullableText,
    sourceRequirementIds: z.array(id),
    acceptanceCriteria: z.array(text.max(2_000)),
    dependencies: z.array(id),
    nonFunctionalRequirements: z.array(text.max(2_000)),
    openQuestions: z.array(text.max(2_000)),
    reviewStatus: z.enum(["Draft", "Reviewed"]),
    humanApprovalStatus: HumanApprovalStatusSchema,
    publicationStatus: z.enum([
      "Not published",
      "Dry run valid",
      "Published",
      "Failed",
    ]),
  })
  .strict();

export const PromptVersionSchema = z
  .object({
    promptId: id,
    workflowStep: text.max(100),
    version: id,
    path: text.max(500),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    active: z.boolean(),
  })
  .strict();

export const ModelUsageSchema = z
  .object({
    usageId: id,
    callId: id,
    projectId: id,
    runId: id,
    workflowStep: text.max(100),
    model: text.max(200),
    promptVersion: id,
    startedAt: isoDateTime,
    latencyMs: z.number().int().nonnegative(),
    inputTokens: z.number().int().nonnegative(),
    cachedInputTokens: z.number().int().nonnegative().nullable(),
    outputTokens: z.number().int().nonnegative(),
    reasoningTokens: z.number().int().nonnegative().nullable(),
    totalTokens: z.number().int().nonnegative(),
    retryCount: z.number().int().min(0).max(1),
    outcome: z.enum(["Success", "Failure"]),
    simulated: z.boolean(),
    estimatedCost: z.number().nonnegative().nullable(),
    currency: z.string().trim().min(3).max(3).nullable(),
  })
  .strict();

export const WorkflowTransitionSchema = z
  .object({
    transitionId: id,
    previousState: WorkflowStateSchema,
    newState: WorkflowStateSchema,
    timestamp: isoDateTime,
    actorType: z.enum(["Human", "System", "Model"]),
    actorId: text.max(200),
    actorDisplayName: text.max(200).nullable().optional(),
    actorRole: ActorRoleSchema.nullable().optional(),
    identityKind: z
      .enum(["authenticated", "local-declared", "system", "model", "unknown"])
      .optional(),
    reason: text.max(2_000),
    relatedArtifactVersion: nullableText,
    modelCallId: id.nullable(),
  })
  .strict();

export const WorkflowRunSchema = z
  .object({
    runId: id,
    projectId: id,
    state: WorkflowStateSchema,
    startedAt: isoDateTime,
    completedAt: isoDateTime.nullable(),
    revisionCount: z.number().int().min(0).max(2),
    blockedReason: nullableText,
    transitions: z.array(WorkflowTransitionSchema),
  })
  .strict();

export const DecisionKindSchema = z.enum([
  "clarification-answer",
  "clarification-defer",
  "conflict-resolution",
  "draft-authorization",
  "scope-change",
  "source-change",
  "requirement-edit",
  "proposal",
  "proposal-acceptance",
  "finding-decision",
  "approval",
  "new-version",
  "project-created",
  "document-language",
  "stakeholder-input",
  "feedback",
  "reset",
  "workflow-operation",
]);
export const DecisionStageSchema = z.enum([
  "discovery",
  "drafting",
  "quality",
  "approval",
  "export",
]);
export const DecisionItemSchema = z
  .object({
    kind: z.enum([
      "project",
      "document",
      "source",
      "question",
      "blocker",
      "stakeholder",
      "feedback",
      "section",
      "requirement",
      "finding",
      "approval",
      "version",
    ]),
    id,
  })
  .strict();
export const DecisionSnapshotReferenceSchema = z
  .object({
    snapshotId: id,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
/** References only: literal source text remains in controlled canonical snapshots. */
export const DecisionTraceSchema = z
  .object({
    kind: DecisionKindSchema,
    summary: text.max(1_000),
    rationale: text.max(4_000),
    stage: DecisionStageSchema,
    documentVersion: nullableText,
    items: z.array(DecisionItemSchema).max(500),
    evidence: z
      .array(
        z
          .object({
            documentId: id,
            chunkId: id.nullable(),
            sourceChecksum: z.string().max(128).nullable(),
          })
          .strict(),
      )
      .max(500),
    beforeSnapshot: DecisionSnapshotReferenceSchema,
    afterSnapshot: DecisionSnapshotReferenceSchema,
    supersedesEventId: id.nullable(),
    proposalEventId: id.nullable(),
    proposedContent: z
      .array(
        z
          .object({
            questionId: id,
            text: text.max(8_000),
            basis: text.max(1_000),
          })
          .strict(),
      )
      .max(100)
      .optional(),
  })
  .strict();

export const AuditEventSchema = z
  .object({
    eventId: id,
    projectId: id,
    runId: id,
    previousState: WorkflowStateSchema.nullable(),
    newState: WorkflowStateSchema.nullable(),
    timestamp: isoDateTime,
    actorType: z.enum(["Human", "System", "Model"]),
    actorId: text.max(200),
    actorDisplayName: text.max(200).nullable().optional(),
    actorRole: ActorRoleSchema.nullable().optional(),
    identityKind: z
      .enum(["authenticated", "local-declared", "system", "model", "unknown"])
      .optional(),
    reason: text.max(2_000),
    relatedArtifactVersion: nullableText,
    modelCallId: id.nullable(),
    correlationId: id,
    metadata: z.record(
      z.string(),
      z.union([z.string(), z.number(), z.boolean(), z.null()]),
    ),
    decision: DecisionTraceSchema.optional(),
  })
  .strict();

export const ReadinessAnalysisSchema = z
  .object({
    analysisId: id,
    projectId: id,
    confirmedInformation: z.array(text.max(2_000)),
    missingInformation: z.array(text.max(2_000)),
    contradictions: z.array(text.max(2_000)),
    ambiguities: z.array(text.max(2_000)),
    unsupportedAssumptions: z.array(text.max(2_000)),
    missingStakeholders: z.array(text.max(500)),
    missingNonFunctionalAreas: z.array(text.max(500)),
    clarificationQuestions: z.array(ClarificationQuestionSchema),
    criticalBlockers: z.array(text.max(2_000)),
    nonBlockingGaps: z.array(text.max(2_000)),
    recommendedSourceAdditions: z.array(text.max(1_000)),
    analyzedAt: isoDateTime,
  })
  .strict();

export const QualityMetricSchema = z
  .object({
    metricId: id,
    label: text.max(200),
    numerator: z.number().int().nonnegative(),
    denominator: z.number().int().nonnegative(),
    calculation: text.max(500),
    status: z.enum(["Good", "Attention", "Blocked", "Not applicable"]),
    relatedFindingIds: z.array(id),
  })
  .strict();

export const ExportApprovalDecisionSchema = z
  .object({ allowed: z.boolean(), reason: text.max(1_000) })
  .strict();

export const SectionQualityScoreSchema = z
  .object({
    sectionId: id,
    title: text.max(200),
    scorePercent: z.number().int().min(0).max(100),
    rating: z.enum(["Very good", "Good", "To be improved"]),
    criteria: z.array(
      z.object({ label: text.max(200), passed: z.boolean() }).strict(),
    ),
    relatedFindingIds: z.array(id),
  })
  .strict();

export const QualityReportSchema = z
  .object({
    reportId: id,
    projectId: id,
    generatedAt: isoDateTime,
    metrics: z.array(QualityMetricSchema),
    compositePercent: z.number().min(0).max(100),
    approvalAllowed: z.boolean(),
    jiraReady: z.boolean(),
    sectionScores: z.array(SectionQualityScoreSchema).default([]),
  })
  .strict();

export const PRDVersionSchema = z
  .object({
    versionId: id,
    projectId: id,
    version: z.string().regex(/^\d+\.\d+(?:-approved)?$/),
    timestamp: isoDateTime,
    actor: text.max(200),
    changeReason: text.max(2_000),
    promptVersion: id.nullable(),
    model: nullableText,
    relatedRunId: id,
    previousVersionId: id.nullable(),
    snapshot: PRDDocumentSchema,
  })
  .strict();

export const IntakeConsistencySchema = z
  .object({
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    checkedAt: isoDateTime,
    mode: z.enum(["Deterministic demo", "Model"]),
    promptVersion: id.nullable().default(null),
    promptChecksum: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable()
      .default(null),
    contradictions: z.array(text.max(2_000)),
    questionIds: z.array(id),
    reviewedBlockerIds: z.array(id).default([]),
  })
  .strict()
  .nullable()
  .default(null);

export const IntakeArchiveSchema = z
  .object({
    archiveId: id,
    projectId: id,
    runId: id,
    versionId: id.nullable(),
    archivedAt: isoDateTime,
    actorDisplayName: text.max(200),
    reason: text.max(2_000),
    metadata: ProjectMetadataSchema,
    sources: z.array(SourceDocumentSchema),
    readiness: ReadinessAnalysisSchema.nullable(),
    clarificationQuestions: z.array(ClarificationQuestionSchema),
    clarificationAnswers: z.array(ClarificationAnswerSchema),
    stakeholderInputs: z.array(StakeholderInputSchema),
    intakeBlockers: z.array(IntakeBlockerSchema).default([]),
    intakeDraftOverride: IntakeDraftOverrideSchema.nullable().default(null),
    qualityReport: QualityReportSchema.nullable(),
    reviewFindings: z.array(ReviewFindingSchema),
    jiraWorkItems: z.array(JiraWorkItemSchema),
    promptVersions: z.array(PromptVersionSchema),
    intakeConsistency: IntakeConsistencySchema,
  })
  .strict();

export const CanonicalProjectSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    metadata: ProjectMetadataSchema,
    sources: z.array(SourceDocumentSchema),
    readiness: ReadinessAnalysisSchema.nullable(),
    clarificationQuestions: z.array(ClarificationQuestionSchema),
    clarificationAnswers: z.array(ClarificationAnswerSchema),
    stakeholderInputs: z.array(StakeholderInputSchema).default([]),
    intakeBlockers: z.array(IntakeBlockerSchema).default([]),
    intakeDraftOverride: IntakeDraftOverrideSchema.nullable().default(null),
    draftFeedback: z.array(DraftFeedbackSchema).default([]),
    intakeConsistency: IntakeConsistencySchema,
    intakeArchives: z.array(IntakeArchiveSchema).default([]),
    prd: PRDDocumentSchema.nullable(),
    prdVersions: z.array(PRDVersionSchema),
    reviewFindings: z.array(ReviewFindingSchema),
    qualityReport: QualityReportSchema.nullable(),
    jiraWorkItems: z.array(JiraWorkItemSchema),
    approvals: z.array(ApprovalSchema),
    workflowRuns: z.array(WorkflowRunSchema).min(1),
    promptVersions: z.array(PromptVersionSchema),
    modelUsage: z.array(ModelUsageSchema),
    auditEvents: z.array(AuditEventSchema),
  })
  .strict();

export const ModelReviewResponseSchema = z
  .object({
    findings: z.array(ReviewFindingSchema),
    summary: text.max(4_000),
  })
  .strict();

export const TargetedRevisionResponseSchema = z
  .object({
    revisedPrd: PRDDocumentSchema,
    changes: z.array(ChangeRecordSchema),
    unresolvedFindingIds: z.array(id),
  })
  .strict();

export type OutputLanguage = z.infer<typeof OutputLanguageSchema>;
export type SourceAuthority = z.infer<typeof SourceAuthoritySchema>;
export type SourceType = z.infer<typeof SourceTypeSchema>;
export type RequirementCategory = z.infer<typeof RequirementCategorySchema>;
export type ProjectMetadata = z.infer<typeof ProjectMetadataSchema>;
export type SourceChunk = z.infer<typeof SourceChunkSchema>;
export type SourceDocument = z.infer<typeof SourceDocumentSchema>;
export type SourceReference = z.infer<typeof SourceReferenceSchema>;
export type ClarificationQuestion = z.infer<typeof ClarificationQuestionSchema>;
export type ClarificationAnswer = z.infer<typeof ClarificationAnswerSchema>;
export type IntakeBlockerResolution = z.infer<
  typeof IntakeBlockerResolutionSchema
>;
export type IntakeBlocker = z.infer<typeof IntakeBlockerSchema>;
export type IntakeDraftOverride = z.infer<typeof IntakeDraftOverrideSchema>;
export type StakeholderInput = z.infer<typeof StakeholderInputSchema>;
export type DraftFeedback = z.infer<typeof DraftFeedbackSchema>;
export type IntakeArchive = z.infer<typeof IntakeArchiveSchema>;
export type ExportApprovalDecision = z.infer<
  typeof ExportApprovalDecisionSchema
>;
export type SectionQualityScore = z.infer<typeof SectionQualityScoreSchema>;
export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterionSchema>;
export type Objective = z.infer<typeof ObjectiveSchema>;
export type Stakeholder = z.infer<typeof StakeholderSchema>;
export type UserJourney = z.infer<typeof UserJourneySchema>;
export type Dependency = z.infer<typeof DependencySchema>;
export type Risk = z.infer<typeof RiskSchema>;
export type OpenQuestion = z.infer<typeof OpenQuestionSchema>;
export type Decision = z.infer<typeof DecisionSchema>;
export type Requirement = z.infer<typeof RequirementSchema>;
export type PRDSection = z.infer<typeof PRDSectionSchema>;
export type Approval = z.infer<typeof ApprovalSchema>;
export type ChangeRecord = z.infer<typeof ChangeRecordSchema>;
export type PRDDocument = z.infer<typeof PRDDocumentSchema>;
export type ReviewFinding = z.infer<typeof ReviewFindingSchema>;
export type JiraWorkItem = z.infer<typeof JiraWorkItemSchema>;
export type PromptVersion = z.infer<typeof PromptVersionSchema>;
export type ModelUsage = z.infer<typeof ModelUsageSchema>;
export type WorkflowState = z.infer<typeof WorkflowStateSchema>;
export type WorkflowTransition = z.infer<typeof WorkflowTransitionSchema>;
export type WorkflowRun = z.infer<typeof WorkflowRunSchema>;
export type AuditEvent = z.infer<typeof AuditEventSchema>;
export type DecisionKind = z.infer<typeof DecisionKindSchema>;
export type DecisionStage = z.infer<typeof DecisionStageSchema>;
export type DecisionTrace = z.infer<typeof DecisionTraceSchema>;
export type ReadinessAnalysis = z.infer<typeof ReadinessAnalysisSchema>;
export type QualityMetric = z.infer<typeof QualityMetricSchema>;
export type QualityReport = z.infer<typeof QualityReportSchema>;
export type PRDVersion = z.infer<typeof PRDVersionSchema>;
export type CanonicalProject = z.infer<typeof CanonicalProjectSchema>;
export type ModelReviewResponse = z.infer<typeof ModelReviewResponseSchema>;
export type TargetedRevisionResponse = z.infer<
  typeof TargetedRevisionResponseSchema
>;
