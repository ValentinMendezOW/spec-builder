import type { CanonicalProject, SourceReference } from "@/lib/schemas";
import { calculateQualityReport } from "@/lib/validation/quality-metrics";
import { hasObservableAcceptanceCriterion } from "@/lib/validation/acceptance-criteria";
import {
  validateCanonicalProject,
  validateSourceReference,
} from "@/lib/validation/deterministic-validator";
import {
  configuredBrdQualityThreshold,
  evaluatePrdApproval,
} from "@/lib/workflow/approval-policy";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import {
  hasCurrentIntakeDraftOverride,
  intakeDraftAllowed,
} from "@/lib/workflow/intake-blockers";
import {
  WorkspaceStateSchema,
  type WorkspaceAction,
  type WorkspaceGap,
  type WorkspaceState,
  type WorkspaceTarget,
} from "@/lib/ux/workspace-schema";

export type {
  WorkspaceAction,
  WorkspaceGap,
  WorkspaceState,
  WorkspaceTarget,
} from "@/lib/ux/workspace-schema";

function completeness(completed: number, total: number) {
  return {
    completed,
    total,
    percent: total ? Math.round((completed / total) * 100) : 0,
  };
}

/** Navigation advertises exact passages only when the saved quote is exact. */
function hasExactEvidence(
  project: CanonicalProject,
  references: readonly SourceReference[],
): boolean {
  return (
    references.length > 0 &&
    references.every((reference) => {
      if (validateSourceReference(project, reference).length) return false;
      const source = project.sources.find(
        (candidate) => candidate.documentId === reference.documentId,
      );
      const chunk = source?.chunks.find(
        (candidate) => candidate.chunkId === reference.chunkId,
      );
      return Boolean(
        source?.extractionStatus === "Extracted" &&
          chunk?.text.includes(reference.shortEvidenceSnippet) &&
          chunk.pageNumber === reference.pageNumber &&
          chunk.sectionHeading === reference.sectionHeading,
      );
    })
  );
}

function action(
  id: string,
  code: WorkspaceAction["code"],
  detail: string,
  relevance: string,
  target: WorkspaceTarget,
  priority: number,
): WorkspaceAction {
  return { id, code, detail, relevance, target, priority };
}

/** A read-only server projection: it never writes answers, findings, or approvals. */
export function projectWorkspace(project: CanonicalProject): WorkspaceState {
  const state = project.workflowRuns.at(-1)?.state ?? "DRAFT_INTAKE";
  const prd = project.prd;
  const currentVersion = project.prdVersions.findLast(
    (version) =>
      version.version === prd?.version &&
      version.projectId === project.metadata.projectId &&
      JSON.stringify(version.snapshot) === JSON.stringify(prd),
  );
  const versionTarget = currentVersion
    ? { versionId: currentVersion.versionId }
    : {};
  const sourcesReady = project.sources.some(
    (source) =>
      source.included &&
      source.extractionStatus === "Extracted" &&
      source.chunks.some((chunk) => chunk.text.trim()),
  );
  const draftOverride = hasCurrentIntakeDraftOverride(project);
  const overriddenQuestions = new Set(
    draftOverride
      ? project.intakeBlockers
          .filter((blocker) => blocker.status === "Open")
          .map((blocker) => blocker.questionId)
      : [],
  );
  const gaps: WorkspaceGap[] = [];
  const actions: WorkspaceAction[] = [];
  const addGap = (gap: WorkspaceGap) => gaps.push(gap);
  if (!sourcesReady && !prd) {
    addGap({
      id: "source-intake",
      kind: "source",
      detail: "Add and include at least one readable source before discovery.",
      target: { kind: "source" },
      blocks: "draft",
      priority: 0,
    });
    actions.push(
      action(
        "add-source",
        "add-source",
        "Add a readable source.",
        "Discovery needs actual reference material; a source plan is not evidence.",
        { kind: "source" },
        0,
      ),
    );
  }
  if (!project.readiness && !prd) {
    addGap({
      id: "discovery-needed",
      kind: "readiness",
      detail: "Run discovery to compare the request with included sources.",
      target: { kind: "question" },
      blocks: "draft",
      priority: 1,
    });
    if (sourcesReady)
      actions.push(
        action(
          "run-discovery",
          "run-discovery",
          "Check the request against the sources.",
          "Targeted questions expose missing information and contributor decisions before drafting.",
          { kind: "question" },
          1,
        ),
      );
  }
  for (const blocker of project.intakeBlockers.filter(
    (entry) => entry.status === "Open",
  )) {
    const target: WorkspaceTarget = {
      kind: "question",
      id: blocker.questionId,
      ...versionTarget,
    };
    addGap({
      id: blocker.blockerId,
      kind: "conflict",
      detail: blocker.description,
      target,
      blocks: !prd && !draftOverride ? "draft" : "approval",
      priority: 0,
    });
    actions.push(
      action(
        blocker.blockerId,
        "resolve-conflict",
        blocker.description,
        "An accountable human must record the decision and evidence; permission to draft does not clear approval or export restrictions.",
        target,
        0,
      ),
    );
  }
  for (const question of project.clarificationQuestions.filter(
    (entry) =>
      entry.status === "Open" &&
      !project.intakeBlockers.some(
        (blocker) => blocker.questionId === entry.questionId,
      ),
  )) {
    const target: WorkspaceTarget = {
      kind: "question",
      id: question.questionId,
    };
    addGap({
      id: question.questionId,
      kind: "question",
      detail: question.question,
      target,
      blocks:
        !prd && !overriddenQuestions.has(question.questionId)
          ? "draft"
          : "guidance",
      priority: question.priority === "Critical" ? 0 : 3,
    });
    actions.push(
      action(
        question.questionId,
        "answer-question",
        question.question,
        question.rationale,
        target,
        prd ? 7 : question.priority === "Critical" ? 0 : 5,
      ),
    );
  }
  for (const stakeholder of project.stakeholderInputs.filter(
    (entry) => entry.inputStatus === "Pending",
  )) {
    const target: WorkspaceTarget = {
      kind: "stakeholder",
      id: stakeholder.stakeholderId,
    };
    addGap({
      id: stakeholder.stakeholderId,
      kind: "stakeholder",
      detail: `${stakeholder.name}: ${stakeholder.targetRole}`,
      target,
      blocks: "guidance",
      priority: 4,
    });
    actions.push(
      action(
        stakeholder.stakeholderId,
        "request-contribution",
        `${stakeholder.name}: ${stakeholder.targetRole}`,
        "The contributor has not yet recorded input or an explicit reason their input is not required.",
        target,
        6,
      ),
    );
  }
  const openFindings = project.reviewFindings.filter(
    (finding) => finding.status === "Open",
  );
  for (const finding of openFindings) {
    const priority = { Critical: 0, High: 1, Medium: 3, Low: 5 }[
      finding.severity
    ];
    const target: WorkspaceTarget = {
      kind: "finding",
      id: finding.findingId,
      ...versionTarget,
    };
    addGap({
      id: finding.findingId,
      kind: "finding",
      detail: finding.explanation,
      target,
      blocks: finding.severity === "Critical" ? "approval" : "guidance",
      priority,
    });
    actions.push(
      action(
        finding.findingId,
        "resolve-finding",
        finding.proposedRemediation,
        finding.explanation,
        target,
        priority,
      ),
    );
  }
  const requiredSections =
    prd?.sections.filter(
      (section) => section.requirementLevel === "Required",
    ) ?? [];
  const completedSections = requiredSections.filter(
    (section) =>
      ["Complete", "Approved"].includes(section.status) &&
      section.content.trim(),
  );
  for (const section of requiredSections.filter(
    (section) => !section.content.trim() || section.status === "Empty",
  )) {
    const target: WorkspaceTarget = {
      kind: "section",
      id: section.sectionId,
      ...versionTarget,
    };
    addGap({
      id: `section-${section.sectionId}`,
      kind: "section",
      detail: section.title,
      target,
      blocks: "approval",
      priority: 2,
    });
    actions.push(
      action(
        `section-${section.sectionId}`,
        "complete-section",
        section.title,
        "This required section is empty. Complete it from reviewed inputs before the next quality assessment.",
        target,
        2,
      ),
    );
  }
  const requirements = prd?.requirements ?? [];
  const unsupported = requirements.filter(
    (requirement) => !hasExactEvidence(project, requirement.sourceReferences),
  );
  const hasObservableCriteria = (requirement: (typeof requirements)[number]) =>
    requirement.acceptanceCriteria.some(hasObservableAcceptanceCriterion);
  for (const requirement of unsupported) {
    const canonicalEvidenceValid =
      requirement.sourceReferences.length > 0 &&
      requirement.sourceReferences.every(
        (reference) => validateSourceReference(project, reference).length === 0,
      );
    const target: WorkspaceTarget = {
      kind: "requirement",
      id: requirement.requirementId,
      ...versionTarget,
    };
    addGap({
      id: `evidence-${requirement.requirementId}`,
      kind: "evidence",
      detail: requirement.title,
      target,
      blocks: canonicalEvidenceValid ? "guidance" : "approval",
      priority: 1,
    });
    actions.push(
      action(
        `evidence-${requirement.requirementId}`,
        "attach-evidence",
        `${requirement.requirementId}: ${requirement.title}`,
        canonicalEvidenceValid
          ? "The canonical reference validates, but its literal excerpt or metadata does not match exactly. Inspect the saved passage; this navigation check does not add an approval gate."
          : "Missing or invalid source passages cannot substantiate this requirement. Inspect an included exact excerpt and record a reviewed citation.",
        target,
        1,
      ),
    );
  }
  for (const requirement of requirements.filter(
    (entry) => !hasObservableCriteria(entry),
  )) {
    const target: WorkspaceTarget = {
      kind: "requirement",
      id: requirement.requirementId,
      ...versionTarget,
    };
    addGap({
      id: `acceptance-${requirement.requirementId}`,
      kind: "acceptance",
      detail: requirement.title,
      target,
      blocks: "guidance",
      priority: 3,
    });
    actions.push(
      action(
        `acceptance-${requirement.requirementId}`,
        "improve-acceptance",
        `${requirement.requirementId}: ${requirement.title}`,
        "Record an observable outcome so the requirement can be tested; rerun quality assessment after editing.",
        target,
        3,
      ),
    );
  }
  const approval = evaluatePrdApproval(project);
  const exportDecision = evaluateCanonicalExportApproval(project);
  const criticalValidation = validateCanonicalProject(project).filter(
    (finding) => finding.status === "Open" && finding.severity === "Critical",
  );
  for (const finding of criticalValidation) {
    if (gaps.some((gap) => gap.id === finding.findingId)) continue;
    const requirementId = finding.affectedRequirementIds[0];
    const section = prd?.sections.find(
      (candidate) =>
        candidate.sectionId === finding.affectedSection ||
        candidate.title === finding.affectedSection,
    );
    addGap({
      id: finding.findingId,
      kind: "finding",
      detail: finding.explanation,
      target: requirementId
        ? { kind: "requirement", id: requirementId, ...versionTarget }
        : section
          ? { kind: "section", id: section.sectionId, ...versionTarget }
          : { kind: "quality", ...versionTarget },
      blocks: "approval",
      priority: 0,
    });
  }
  const report = calculateQualityReport(project);
  const approvedPredecessor =
    exportDecision.allowed && currentVersion?.previousVersionId
      ? project.prdVersions.find(
          (version) => version.versionId === currentVersion.previousVersionId,
        )
      : null;
  const assessedVersions = new Set(
    [prd?.version, approvedPredecessor?.version].filter(Boolean),
  );
  const reviewed = Boolean(
    prd &&
      currentVersion &&
      project.qualityReport &&
      project.qualityReport.compositePercent === report.compositePercent &&
      project.auditEvents.some(
        (event) =>
          event.runId === project.workflowRuns.at(-1)?.runId &&
          event.relatedArtifactVersion &&
          assessedVersions.has(event.relatedArtifactVersion) &&
          ["MODEL_REVIEW", "FINAL_VALIDATION"].includes(event.newState ?? "") &&
          Date.parse(event.timestamp) >=
            Date.parse(
              event.relatedArtifactVersion === prd.version
                ? currentVersion.timestamp
                : (approvedPredecessor?.timestamp ?? currentVersion.timestamp),
            ),
      ),
  );
  if (prd && !reviewed && prd.status !== "Approved") {
    addGap({
      id: "quality-assessment",
      kind: "review",
      detail:
        "Reassess the current document version before claiming a quality improvement.",
      target: { kind: "quality", ...versionTarget },
      blocks: "approval",
      priority: 2,
    });
    actions.push(
      action(
        "quality-assessment",
        "run-review",
        "Assess the current document version.",
        "The displayed check is provisional until a quality assessment is recorded for this version. A score never replaces human sign-off.",
        { kind: "quality", ...versionTarget },
        4,
      ),
    );
  }
  if (prd && !approval.allowed && prd.status !== "Approved") {
    approval.reasons.forEach((reason, index) =>
      addGap({
        id: `approval-policy-${index}`,
        kind: "approval",
        detail: reason,
        target: { kind: "quality", ...versionTarget },
        blocks: "approval",
        priority: 2,
      }),
    );
  }
  gaps.sort((left, right) => left.priority - right.priority);
  const draftPrerequisites = gaps.filter((gap) => gap.blocks === "draft");
  const approvalBlockers = gaps.filter((gap) => gap.blocks === "approval");
  const draftAllowed = Boolean(
    !prd &&
      sourcesReady &&
      project.readiness &&
      state === "READY_TO_GENERATE" &&
      intakeDraftAllowed(project),
  );
  const approvalReady = Boolean(
    prd && approval.allowed && reviewed && criticalValidation.length === 0,
  );
  const exported = project.auditEvents.some(
    (event) =>
      event.newState === "EXPORTED" &&
      event.runId === project.workflowRuns.at(-1)?.runId &&
      event.relatedArtifactVersion === prd?.version &&
      Boolean(currentVersion) &&
      Date.parse(event.timestamp) >= Date.parse(currentVersion!.timestamp),
  );
  const generating = state === "GENERATING";
  const currentStage: WorkspaceState["currentStage"] = !prd
    ? draftAllowed || generating
      ? "drafting"
      : "discovery"
    : exportDecision.allowed
      ? "export"
      : approvalReady
        ? "approval"
        : "quality";
  const completed = {
    discovery: Boolean(prd) || draftAllowed || generating,
    drafting: Boolean(prd),
    quality: reviewed && (approvalReady || exportDecision.allowed),
    approval: exportDecision.allowed,
    export: exported && exportDecision.allowed,
  };
  const stages: WorkspaceState["stages"] = (
    ["discovery", "drafting", "quality", "approval", "export"] as const
  ).map((id) => ({
    id,
    status: completed[id]
      ? "complete"
      : id === currentStage
        ? state === "FAILED" ||
          state === "BLOCKED" ||
          (id === "discovery" && draftPrerequisites.length > 0) ||
          (id === "quality" && approvalBlockers.length > 0)
          ? "blocked"
          : "current"
        : "upcoming",
  }));
  let nextAction: WorkspaceAction | null =
    [...actions].sort((left, right) => left.priority - right.priority)[0] ??
    null;
  if (draftAllowed)
    nextAction = action(
      "draft-document",
      "draft-document",
      "Create the first full draft.",
      "Drafting prerequisites are recorded; unresolved approved-to-draft decisions still gate final sign-off.",
      { kind: "section" },
      0,
    );
  if (approvalReady)
    nextAction = action(
      "human-approval",
      "human-approval",
      "Review and explicitly approve this document version.",
      "Only the named human reviewer can authorize final sign-off.",
      { kind: "quality", ...versionTarget },
      0,
    );
  if (exportDecision.allowed)
    nextAction = action(
      "export-document",
      "export-document",
      "Download the approved document.",
      "The exact current version matches its recorded human approval and quality review.",
      { kind: "quality", ...versionTarget },
      0,
    );
  const excluded = new Set([
    "unresolved-contradictions",
    "critical-findings",
    "high-findings",
    "human-approval-completion",
    "domain-quality-guide-threshold",
  ]);
  const contributing = report.metrics.filter(
    (metric) => metric.denominator > 0 && !excluded.has(metric.metricId),
  );
  return WorkspaceStateSchema.parse({
    stages,
    progress: {
      completedStages: stages.filter((stage) => stage.status === "complete")
        .length,
      totalStages: 5,
      percent:
        stages.filter((stage) => stage.status === "complete").length * 20,
    },
    currentStage,
    nextAction,
    documentCompleteness: completeness(
      completedSections.length,
      requiredSections.length,
    ),
    requirementCompleteness: completeness(
      requirements.filter(
        (requirement) =>
          hasExactEvidence(project, requirement.sourceReferences) &&
          hasObservableCriteria(requirement),
      ).length,
      requirements.length,
    ),
    gaps,
    draftPrerequisites,
    approvalBlockers,
    draftAllowed,
    approvalReady,
    exportDecision,
    quality: {
      status: !prd ? "unassessed" : reviewed ? "reviewed" : "provisional",
      score: prd ? report.compositePercent : null,
      assessedVersion: reviewed ? prd?.version : null,
      threshold: configuredBrdQualityThreshold(project),
      actions:
        prd?.status === "Approved"
          ? []
          : actions
              .sort((left, right) => left.priority - right.priority)
              .filter(
                (candidate, index, all) =>
                  all.findIndex(
                    (other) =>
                      other.target.kind === candidate.target.kind &&
                      other.target.id === candidate.target.id,
                  ) === index,
              )
              .slice(0, 3),
      criteria: report.metrics.map((metric) => {
        const included = contributing.includes(metric);
        return {
          id: metric.metricId,
          label: metric.label,
          numerator: metric.numerator,
          denominator: metric.denominator,
          included,
          weightPercent: included ? 100 / contributing.length : 0,
          contributionPercent: included
            ? (metric.numerator / metric.denominator / contributing.length) *
              100
            : 0,
          calculation: metric.calculation,
          findingIds: metric.relatedFindingIds,
          status: metric.status,
        };
      }),
      blockingFindingIds: openFindings
        .filter((finding) => finding.severity === "Critical")
        .map((finding) => finding.findingId),
      missingEvidenceCount: unsupported.length,
    },
  });
}
