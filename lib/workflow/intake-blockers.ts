import { createHash, randomUUID } from "node:crypto";
import { ResolveIntakeBlockerPayloadSchema } from "@/lib/api/intake-payloads";
import {
  CanonicalProjectSchema,
  IntakeBlockerSchema,
  IntakeDraftOverrideSchema,
  type CanonicalProject,
  type ClarificationQuestion,
  type IntakeBlocker,
  type SourceReference,
} from "@/lib/schemas";
import {
  validateCanonicalProject,
  validateSourceReference,
} from "@/lib/validation/deterministic-validator";
import { nextDraftVersion } from "@/lib/workflow/artifact-versions";
import { transitionWorkflow } from "@/lib/workflow/state-machine";
import {
  deterministicReviewFindingInLanguage,
  operationNarrative,
  operationQuotedDetail,
  type OperationResponseLanguage,
} from "@/lib/workflow/operation-narrative-language";

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function intakeBlockerDescriptionKey(description: string): string {
  return description
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** A decision applies to its exact source/scope/contributor context, not later edits. */
export function intakeBlockerFingerprint(project: CanonicalProject): string {
  const linkedQuestions = new Set(
    project.intakeBlockers.map((entry) => entry.questionId),
  );
  return digest({
    runId: project.workflowRuns.at(-1)!.runId,
    scope: {
      ...project.metadata,
      createdAt: undefined,
      updatedAt: undefined,
      demoMode: undefined,
    },
    sources: project.sources.map((source) => ({
      documentId: source.documentId,
      checksum: source.checksum,
      included: source.included,
      authority: source.authority,
      extractionStatus: source.extractionStatus,
      chunks: source.chunks.map((chunk) => [
        chunk.chunkId,
        chunk.text,
        chunk.pageNumber,
        chunk.sectionHeading,
      ]),
    })),
    stakeholders: project.stakeholderInputs.map((entry) => [
      entry.stakeholderId,
      entry.name,
      entry.targetRole,
      entry.inputStatus,
      entry.response,
    ]),
    // Resolving another blocker does not invalidate an earlier decision. Changes
    // to the ordinary discovery answers do require those decisions to be reviewed.
    questions: project.clarificationQuestions
      .filter((question) => !linkedQuestions.has(question.questionId))
      .map(({ status: _status, ...question }) => {
        void _status;
        return question;
      }),
    answers: project.clarificationAnswers
      .filter((answer) => !linkedQuestions.has(answer.questionId))
      .map((answer) => [
        answer.questionId,
        answer.disposition,
        answer.response,
        answer.answeredBy,
      ]),
  });
}

export const INTAKE_LANGUAGE_BINDING_KIND = "document-language-change-v1";
export const INTAKE_LANGUAGE_BINDING_REASON =
  "Changed the language for the next BRD draft.";

/**
 * Existing human decisions may cross a server-recorded language-only change.
 * Recompute both ends against today's content: an audit record can never carry a
 * decision into changed scope, sources, contributors, answers, or another run.
 * New resolution submissions still require the exact current fingerprint below.
 */
function hasCurrentDecisionFingerprint(
  project: CanonicalProject,
  recordedFingerprint: string,
  recordedAt: string,
  currentFingerprint = intakeBlockerFingerprint(project),
): boolean {
  if (recordedFingerprint === currentFingerprint) return true;
  const run = project.workflowRuns.at(-1)!;
  const fingerprints = {
    English: intakeBlockerFingerprint({
      ...project,
      metadata: { ...project.metadata, outputLanguage: "English" },
    }),
    Spanish: intakeBlockerFingerprint({
      ...project,
      metadata: { ...project.metadata, outputLanguage: "Spanish" },
    }),
  };
  let fingerprint = recordedFingerprint;
  let timestamp = Date.parse(recordedAt);
  for (const event of project.auditEvents) {
    const binding = event.metadata;
    const previousLanguage = binding.previousLanguage;
    const outputLanguage = binding.outputLanguage;
    const eventTimestamp = Date.parse(event.timestamp);
    if (
      event.projectId !== project.metadata.projectId ||
      event.runId !== run.runId ||
      event.actorType !== "Human" ||
      event.actorId !== "local-user" ||
      event.reason !== INTAKE_LANGUAGE_BINDING_REASON ||
      event.relatedArtifactVersion !== null ||
      event.modelCallId !== null ||
      !event.previousState ||
      event.previousState !== event.newState ||
      ![
        "DRAFT_INTAKE",
        "SOURCES_INGESTED",
        "READINESS_ANALYZED",
        "CLARIFICATION_REQUIRED",
        "READY_TO_GENERATE",
        "BLOCKED",
      ].includes(event.previousState) ||
      eventTimestamp <= timestamp ||
      binding.kind !== INTAKE_LANGUAGE_BINDING_KIND ||
      typeof binding.actorDisplayName !== "string" ||
      !binding.actorDisplayName.trim() ||
      !["English", "Spanish"].includes(String(previousLanguage)) ||
      !["English", "Spanish"].includes(String(outputLanguage)) ||
      previousLanguage === outputLanguage ||
      binding.previousIntakeBlockerFingerprint !== fingerprint
    )
      continue;
    if (
      (previousLanguage !== "English" && previousLanguage !== "Spanish") ||
      (outputLanguage !== "English" && outputLanguage !== "Spanish") ||
      binding.previousIntakeBlockerFingerprint !==
        fingerprints[previousLanguage] ||
      binding.intakeBlockerFingerprint !== fingerprints[outputLanguage]
    )
      continue;
    fingerprint = binding.intakeBlockerFingerprint;
    timestamp = eventTimestamp;
  }
  return fingerprint === currentFingerprint;
}

function exactReference(
  project: CanonicalProject,
  reference: SourceReference,
): boolean {
  if (validateSourceReference(project, reference).length) return false;
  const source = project.sources.find(
    (entry) => entry.documentId === reference.documentId,
  );
  const chunk = source?.chunks.find(
    (entry) => entry.chunkId === reference.chunkId,
  );
  return Boolean(
    source?.included &&
      source.extractionStatus === "Extracted" &&
      chunk &&
      reference.pageNumber === chunk.pageNumber &&
      reference.sectionHeading === chunk.sectionHeading &&
      reference.shortEvidenceSnippet.trim() &&
      chunk.text.includes(reference.shortEvidenceSnippet),
  );
}

function questionFor(
  project: CanonicalProject,
  blocker: IntakeBlocker,
  language: OperationResponseLanguage = project.metadata.outputLanguage,
): ClarificationQuestion {
  const spanish = language === "Spanish";
  return {
    questionId: blocker.questionId,
    projectId: blocker.projectId,
    question:
      `${spanish ? "¿Qué decisión y evidencia del responsable resuelven este bloqueo?" : "Which accountable human decision and evidence resolve this blocker?"} ${operationQuotedDetail(blocker.description, language)}`.slice(
        0,
        1_000,
      ),
    priority: "Critical",
    affectedSection: operationNarrative("Business context and scope", language),
    affectedRequirementId: null,
    targetRole: blocker.targetRole,
    purpose: blocker.origin === "Consistency" ? "Contradiction" : "Source gap",
    stakeholderId: null,
    sourceReferences: structuredClone(blocker.sourceReferences),
    rationale: spanish
      ? "Registra una resolución humana específica y su evidencia. Responder otra pregunta, una suposición o autorizar un borrador no resuelve este bloqueo."
      : "Record a specific human resolution and its evidence. Another question's answer, an assumption, or permission to draft cannot resolve this blocker.",
    status: blocker.status === "Resolved" ? "Answered" : "Open",
  };
}

/** All identifiers and initial statuses are assigned here, never by a model. */
export function addIntakeBlockers(
  project: CanonicalProject,
  descriptions: readonly string[],
  origin: IntakeBlocker["origin"],
  candidateQuestions: readonly ClarificationQuestion[] = project.clarificationQuestions,
  boundQuestions: ReadonlyMap<string, ClarificationQuestion> = new Map(),
): void {
  const runId = project.workflowRuns.at(-1)!.runId;
  for (const description of descriptions) {
    if (
      project.intakeBlockers.some(
        (entry) =>
          entry.runId === runId &&
          intakeBlockerDescriptionKey(entry.description) ===
            intakeBlockerDescriptionKey(description),
      )
    )
      continue;
    const blockerId = `intake-blocker-${digest([project.metadata.projectId, runId, origin, intakeBlockerDescriptionKey(description)]).slice(0, 40)}`;
    if (project.intakeBlockers.some((entry) => entry.blockerId === blockerId))
      continue;
    const candidate =
      boundQuestions.get(description) ??
      candidateQuestions.find((question) =>
        intakeBlockerDescriptionKey(
          `${question.question} ${question.rationale}`,
        ).includes(intakeBlockerDescriptionKey(description).slice(0, 100)),
      );
    const targetRole =
      candidate?.targetRole ??
      (/privacy|retention|control|risk|privacidad|retención|riesgo/i.test(
        description,
      )
        ? "Risk Control Assurer"
        : /integration|architecture|service|non.functional|integración|arquitectura/i.test(
              description,
            )
          ? "Solutions Architect"
          : "Product Owner");
    const blocker = IntakeBlockerSchema.parse({
      blockerId,
      projectId: project.metadata.projectId,
      runId,
      origin,
      description,
      questionId: `cq-${blockerId}`,
      targetRole,
      sourceReferences: (candidate?.sourceReferences ?? [])
        .filter((reference) => exactReference(project, reference))
        .slice(0, 50),
      status: "Open",
      inputFingerprint: intakeBlockerFingerprint(project),
      resolutions: [],
    });
    project.intakeBlockers.push(blocker);
    // Typed live bindings retain the actual question and its review context. Only
    // identifiers and human disposition are assigned by the server.
    if (boundQuestions.has(description) && candidate)
      project.clarificationQuestions.push({
        ...structuredClone(candidate),
        questionId: blocker.questionId,
        projectId: blocker.projectId,
        sourceReferences: structuredClone(blocker.sourceReferences),
        priority: "Critical",
        status: "Open",
      });
  }
}

/** Hydrate active legacy blockers conservatively, leaving saved archives untouched. */
export function refreshIntakeBlockers(
  project: CanonicalProject,
  language: OperationResponseLanguage = project.metadata.outputLanguage,
): void {
  if (project.prd) return;
  if (project.readiness) {
    addIntakeBlockers(project, project.readiness.criticalBlockers, "Readiness");
    const run = project.workflowRuns.at(-1)!;
    if (
      run.state === "BLOCKED" &&
      !project.intakeBlockers.length &&
      run.blockedReason
    )
      addIntakeBlockers(project, [run.blockedReason], "Readiness");
  }
  const fingerprint = intakeBlockerFingerprint(project);
  for (const blocker of project.intakeBlockers) {
    if (
      blocker.runId !== project.workflowRuns.at(-1)!.runId ||
      blocker.projectId !== project.metadata.projectId
    )
      throw Object.assign(
        new Error("The active blocker belongs to a different intake run."),
        { code: "CONFLICT" },
      );
    const resolution = blocker.resolutions.at(-1);
    if (
      blocker.status === "Resolved" &&
      (!resolution ||
        !hasCurrentDecisionFingerprint(
          project,
          resolution.inputFingerprint,
          resolution.resolvedAt,
          fingerprint,
        ))
    )
      blocker.status = "Open";
    blocker.inputFingerprint = fingerprint;
    const question = project.clarificationQuestions.find(
      (entry) => entry.questionId === blocker.questionId,
    );
    if (!question)
      project.clarificationQuestions.push(
        questionFor(project, blocker, language),
      );
    else question.status = blocker.status === "Resolved" ? "Answered" : "Open";
  }
  if (
    project.intakeDraftOverride &&
    !hasCurrentDecisionFingerprint(
      project,
      project.intakeDraftOverride.inputFingerprint,
      project.intakeDraftOverride.createdAt,
      fingerprint,
    )
  )
    project.intakeDraftOverride = null;
  if (project.readiness)
    project.readiness.clarificationQuestions = structuredClone(
      project.clarificationQuestions,
    );
}

export function openIntakeBlockers(project: CanonicalProject): IntakeBlocker[] {
  return project.intakeBlockers.filter((entry) => entry.status === "Open");
}

export function hasCurrentIntakeDraftOverride(
  project: CanonicalProject,
): boolean {
  const decision = project.intakeDraftOverride;
  return Boolean(
    decision &&
      hasCurrentDecisionFingerprint(
        project,
        decision.inputFingerprint,
        decision.createdAt,
      ) &&
      openIntakeBlockers(project).every((entry) =>
        decision.blockerIds.includes(entry.blockerId),
      ),
  );
}

export function hasOpenQuestionsBlockingDraft(
  project: CanonicalProject,
): boolean {
  const overridden = hasCurrentIntakeDraftOverride(project)
    ? new Set(openIntakeBlockers(project).map((entry) => entry.questionId))
    : new Set<string>();
  return project.clarificationQuestions.some(
    (question) =>
      (question.status === "Open" ||
        (question.status === "Deferred" &&
          question.purpose === "Contradiction")) &&
      !overridden.has(question.questionId),
  );
}

export function intakeDraftAllowed(project: CanonicalProject): boolean {
  return (
    (!openIntakeBlockers(project).length ||
      hasCurrentIntakeDraftOverride(project)) &&
    !hasOpenQuestionsBlockingDraft(project)
  );
}

function nextTimestamp(project: CanonicalProject): string {
  return new Date(
    Math.max(
      Date.now(),
      Date.parse(project.metadata.updatedAt) + 1,
      Date.parse(
        project.auditEvents.at(-1)?.timestamp ?? project.metadata.updatedAt,
      ) + 1,
    ),
  ).toISOString();
}

/** Reconcile the active intake state without clearing any substantive decision. */
export function updateIntakeBlockerState(
  project: CanonicalProject,
  actorId: string,
  correlationId: string,
  language: OperationResponseLanguage = project.metadata.outputLanguage,
): void {
  refreshIntakeBlockers(project, language);
  if (project.prd) return;
  const run = project.workflowRuns.at(-1)!;
  if (
    !["BLOCKED", "CLARIFICATION_REQUIRED", "READY_TO_GENERATE"].includes(
      run.state,
    )
  )
    return;
  const newState =
    openIntakeBlockers(project).length &&
    !hasCurrentIntakeDraftOverride(project)
      ? ("BLOCKED" as const)
      : hasOpenQuestionsBlockingDraft(project)
        ? ("CLARIFICATION_REQUIRED" as const)
        : ("READY_TO_GENERATE" as const);
  // Unknown legacy blocked states require their own explicit human disposition.
  if (run.state === "BLOCKED" && !project.intakeBlockers.length) return;
  if (run.state === newState) return;
  const timestamp = nextTimestamp(project);
  const transition = transitionWorkflow(run, {
    newState,
    timestamp,
    actorType: "Human",
    actorId,
    reason:
      newState === "BLOCKED"
        ? "Critical intake decisions remain open or changed evidence requires renewed human resolution."
        : newState === "CLARIFICATION_REQUIRED"
          ? "Specific blocker decisions are recorded; ordinary intake questions still require a human disposition."
          : "All intake questions and specific blocker decisions are complete, or a current human decision permits drafting with visible unresolved blockers.",
    correlationId,
  });
  project.workflowRuns[project.workflowRuns.length - 1] = transition.run;
  project.auditEvents.push(transition.auditEvent);
  project.metadata.updatedAt = timestamp;
}

export function resolveIntakeBlocker(
  raw: CanonicalProject,
  payload: Record<string, unknown>,
  correlationId = `corr-${randomUUID()}`,
): CanonicalProject {
  const input = ResolveIntakeBlockerPayloadSchema.parse(payload);
  const project = CanonicalProjectSchema.parse(structuredClone(raw));
  const responseLanguage =
    input.responseLanguage ?? project.metadata.outputLanguage;
  const state = project.workflowRuns.at(-1)!.state;
  if (project.prd?.status === "Approved" || project.prd?.approval)
    throw Object.assign(
      new Error(
        "Approved documents are immutable. Start a new version before changing intake decisions.",
      ),
      { code: "CONFLICT" },
    );
  if (
    !(
      project.prd
        ? [
            "GENERATED",
            "DETERMINISTIC_VALIDATION",
            "HUMAN_REVIEW",
            "REVISION_REQUIRED",
            "FINAL_VALIDATION",
            "BLOCKED",
          ]
        : ["BLOCKED", "CLARIFICATION_REQUIRED", "READY_TO_GENERATE"]
    ).includes(state)
  )
    throw Object.assign(
      new Error(
        "Wait for the active operation to finish before resolving intake decisions.",
      ),
      { code: "CONFLICT" },
    );
  refreshIntakeBlockers(project, responseLanguage);
  const blocker = project.intakeBlockers.find(
    (entry) => entry.blockerId === input.blockerId,
  );
  if (!blocker || blocker.status !== "Open")
    throw Object.assign(
      new Error(
        "Choose an existing open intake blocker and review its current evidence.",
      ),
      { code: "CONFLICT" },
    );
  if (input.inputFingerprint !== intakeBlockerFingerprint(project))
    throw Object.assign(
      new Error(
        "The intake evidence changed. Refresh and review this blocker before recording a resolution.",
      ),
      { code: "CONFLICT" },
    );
  if (
    input.sourceReferences.some(
      (reference) => !exactReference(project, reference),
    )
  )
    throw Object.assign(
      new Error(
        "Blocker evidence must quote an exact passage from a currently included source.",
      ),
      { code: "CONFLICT" },
    );
  const timestamp = nextTimestamp(project);
  const actorId = input.actorId ?? "local-product-owner";
  const actorDisplayName = input.actorDisplayName ?? "Product Owner";
  blocker.resolutions.push({
    resolutionId: `intake-resolution-${randomUUID()}`,
    response: input.response,
    evidence: input.evidence,
    sourceReferences: structuredClone(input.sourceReferences),
    actorId,
    actorDisplayName,
    resolvedAt: timestamp,
    inputFingerprint: intakeBlockerFingerprint(project),
    artifactVersion: project.prd?.version ?? null,
  });
  blocker.status = "Resolved";
  const answer = {
    answerId: `answer-${randomUUID()}`,
    questionId: blocker.questionId,
    disposition: "Answered" as const,
    response: input.response,
    answeredBy: actorDisplayName,
    answeredAt: timestamp,
  };
  const existing = project.clarificationAnswers.find(
    (entry) => entry.questionId === blocker.questionId,
  );
  if (existing) Object.assign(existing, answer);
  else project.clarificationAnswers.push(answer);
  const question = project.clarificationQuestions.find(
    (entry) => entry.questionId === blocker.questionId,
  );
  if (question) question.status = "Answered";
  project.intakeConsistency = null;
  project.metadata.updatedAt = timestamp;
  project.auditEvents.push({
    eventId: `audit-${randomUUID()}`,
    projectId: project.metadata.projectId,
    runId: project.workflowRuns.at(-1)!.runId,
    previousState: null,
    newState: null,
    timestamp,
    actorType: "Human",
    actorId,
    reason:
      "Recorded a specific human intake blocker resolution and its reviewed evidence; document approval is unchanged.",
    relatedArtifactVersion: project.prd?.version ?? null,
    modelCallId: null,
    correlationId,
    metadata: {
      blockerId: blocker.blockerId,
      resolutionId: blocker.resolutions.at(-1)!.resolutionId,
      actorDisplayName,
      sourceReferenceCount: input.sourceReferences.length,
    },
  });
  if (project.prd) {
    const prd = project.prd;
    const oldVersion = prd.version;
    const version = nextDraftVersion(project);
    prd.version = version;
    prd.status = "Draft";
    prd.approval = null;
    prd.updatedAt = timestamp;
    for (const requirement of prd.requirements) {
      requirement.humanApprovalStatus = "Not approved";
      requirement.reviewStatus = "Needs review";
      for (const criterion of requirement.acceptanceCriteria)
        criterion.reviewStatus = "Needs review";
    }
    prd.changeLog.push({
      changeId: `change-intake-${randomUUID()}`,
      before:
        responseLanguage === "Spanish"
          ? `El bloqueo de descubrimiento ${blocker.blockerId} seguía abierto en el borrador ${oldVersion}.`
          : `Intake blocker ${blocker.blockerId} remained open in draft ${oldVersion}.`,
      after:
        responseLanguage === "Spanish"
          ? `Decisión humana registrada por ${actorDisplayName}: ${input.response}\nEvidencia humana: ${input.evidence}\nEl texto del documento aún requiere conciliación.`
          : `Human decision recorded by ${actorDisplayName}: ${input.response}\nHuman evidence: ${input.evidence}\nDocument prose still requires reconciliation.`,
      reason:
        responseLanguage === "Spanish"
          ? "Se registró una decisión humana de descubrimiento durante la revisión del primer borrador; es necesario conciliar el documento y repetir la revisión de calidad."
          : "Recorded a human intake decision during first-draft review; renewed document reconciliation and quality review are required.",
      findingIdsAddressed: [],
      requirementIdMapping: {},
    });
    project.prdVersions.push({
      versionId: `prd-version-intake-${randomUUID()}`,
      projectId: project.metadata.projectId,
      version,
      timestamp,
      actor: actorDisplayName,
      changeReason:
        responseLanguage === "Spanish"
          ? "Decisión humana de descubrimiento registrada; el texto del borrador requiere conciliación y una nueva revisión."
          : "Human intake decision recorded; draft prose requires reconciliation and renewed review.",
      promptVersion: null,
      model: null,
      relatedRunId: project.workflowRuns.at(-1)!.runId,
      previousVersionId: project.prdVersions.at(-1)?.versionId ?? null,
      snapshot: structuredClone(prd),
    });
    project.qualityReport = null;
    project.jiraWorkItems = [];
    project.reviewFindings = [
      ...project.reviewFindings.filter(
        (finding) => finding.source !== "Deterministic",
      ),
      ...validateCanonicalProject(project).map((finding) =>
        deterministicReviewFindingInLanguage(finding, responseLanguage),
      ),
    ];
    if (state !== "GENERATED") {
      const transition = transitionWorkflow(project.workflowRuns.at(-1)!, {
        newState: "GENERATED",
        timestamp,
        actorType: "Human",
        actorId,
        reason:
          "A human intake decision changed the draft review context; reconcile the prose and rerun quality review before sign-off.",
        relatedArtifactVersion: version,
        correlationId,
      });
      project.workflowRuns[project.workflowRuns.length - 1] = transition.run;
      project.auditEvents.push(transition.auditEvent);
    }
  }
  updateIntakeBlockerState(project, actorId, correlationId, responseLanguage);
  return CanonicalProjectSchema.parse(project);
}

export function recordIntakeDraftOverride(
  project: CanonicalProject,
  rationale: string,
  actorId: string,
  actorDisplayName: string,
  timestamp: string,
): void {
  refreshIntakeBlockers(project);
  const blockerIds = openIntakeBlockers(project).map(
    (entry) => entry.blockerId,
  );
  if (!blockerIds.length) return;
  project.intakeDraftOverride = IntakeDraftOverrideSchema.parse({
    overrideId: `intake-draft-override-${randomUUID()}`,
    blockerIds,
    rationale,
    actorId,
    actorDisplayName,
    createdAt: timestamp,
    inputFingerprint: intakeBlockerFingerprint(project),
  });
}
