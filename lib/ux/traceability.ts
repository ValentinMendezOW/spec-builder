import { isActorRole } from "@/lib/bbva-roles";
import type {
  CanonicalProject,
  PRDDocument,
  ReviewFinding,
  SourceDocument,
  SourceReference,
} from "@/lib/schemas";
import {
  recordedActorName,
  recordedVersionActor,
} from "@/lib/ux/decision-history";
import { validateSourceReference } from "@/lib/validation/source-reference";

export type InterfaceLanguage = "en" | "es";
export type TraceabilityTarget = {
  kind:
    | "source"
    | "requirement"
    | "section"
    | "question"
    | "stakeholder"
    | "quality"
    | "finding";
  id?: string;
  chunkId?: string;
  versionId?: string;
};

export type TraceabilityContext = {
  versionId: string | null;
  version: string | null;
  document: PRDDocument | null;
  sources: SourceDocument[];
  sourceSnapshot: "current" | "archived" | "unavailable";
  stakeholderInputs: CanonicalProject["stakeholderInputs"];
  questions: CanonicalProject["clarificationQuestions"];
  blockers: CanonicalProject["intakeBlockers"];
  contradictions: string[];
  unsupportedAssumptions: string[];
  findings: ReviewFinding[];
  quality: CanonicalProject["qualityReport"];
};

/** Historical evidence is checked only against its own archived source context. */
export function traceabilityContext(
  project: CanonicalProject,
  selectedVersionId = "current",
): TraceabilityContext {
  if (selectedVersionId === "current") {
    return {
      versionId: null,
      version: project.prd?.version ?? null,
      document: project.prd,
      sources: project.sources,
      sourceSnapshot: "current",
      stakeholderInputs: project.stakeholderInputs,
      questions: project.clarificationQuestions,
      blockers: project.intakeBlockers,
      contradictions: [
        ...new Set([
          ...(project.readiness?.contradictions ?? []),
          ...(project.intakeConsistency?.contradictions ?? []),
        ]),
      ],
      unsupportedAssumptions: project.readiness?.unsupportedAssumptions ?? [],
      findings: project.reviewFindings,
      quality: project.qualityReport,
    };
  }
  const version = project.prdVersions.find(
    (entry) =>
      entry.versionId === selectedVersionId &&
      entry.projectId === project.metadata.projectId &&
      entry.snapshot.projectId === project.metadata.projectId,
  );
  const archive = version
    ? project.intakeArchives.findLast(
        (entry) =>
          entry.versionId === version.versionId &&
          entry.projectId === project.metadata.projectId &&
          entry.runId === version.relatedRunId,
      )
    : undefined;
  return {
    versionId: version?.versionId ?? selectedVersionId,
    version: version?.version ?? null,
    document: version?.snapshot ?? null,
    sources: archive?.sources ?? [],
    sourceSnapshot: archive ? "archived" : "unavailable",
    stakeholderInputs: archive?.stakeholderInputs ?? [],
    questions: archive?.clarificationQuestions ?? [],
    blockers: archive?.intakeBlockers ?? [],
    contradictions: [
      ...new Set([
        ...(archive?.readiness?.contradictions ?? []),
        ...(archive?.intakeConsistency?.contradictions ?? []),
      ]),
    ],
    unsupportedAssumptions: archive?.readiness?.unsupportedAssumptions ?? [],
    findings: archive?.reviewFindings ?? [],
    quality: archive?.qualityReport ?? null,
  };
}

export type EvidenceIssue =
  | "snapshot-unavailable"
  | "unknown-document"
  | "unknown-chunk"
  | "excluded-document"
  | "source-unreadable"
  | "wrong-document"
  | "wrong-page"
  | "wrong-authority"
  | "quote-not-present"
  | "heading-mismatch";

export function inspectEvidence(
  context: Pick<TraceabilityContext, "sources" | "sourceSnapshot">,
  reference: SourceReference,
): { valid: boolean; issues: EvidenceIssue[] } {
  if (context.sourceSnapshot === "unavailable") {
    return { valid: false, issues: ["snapshot-unavailable"] };
  }
  const canonicalIssues = validateSourceReference(context, reference);
  const source = context.sources.find(
    (candidate) => candidate.documentId === reference.documentId,
  );
  if (!source) return { valid: false, issues: ["unknown-document"] };
  const chunk = source.chunks.find(
    (candidate) => candidate.chunkId === reference.chunkId,
  );
  if (!chunk) return { valid: false, issues: ["unknown-chunk"] };
  const issues: EvidenceIssue[] = [];
  if (!source.included) issues.push("excluded-document");
  if (source.extractionStatus !== "Extracted") issues.push("source-unreadable");
  if (chunk.documentId !== source.documentId) issues.push("wrong-document");
  if (reference.pageNumber !== chunk.pageNumber) issues.push("wrong-page");
  if (reference.sourceAuthority !== source.authority)
    issues.push("wrong-authority");
  // The existing validator remains authoritative. The traceability viewer also
  // distinguishes literal excerpts from normalized matches without altering gates.
  if (!chunk.text.includes(reference.shortEvidenceSnippet))
    issues.push("quote-not-present");
  if (reference.sectionHeading !== chunk.sectionHeading)
    issues.push("heading-mismatch");
  if (canonicalIssues.length && !issues.length)
    issues.push("quote-not-present");
  return { valid: issues.length === 0, issues };
}

export type SourceGroup = "reference" | "sme" | "supporting";
export function sourceGroup(source: SourceDocument): SourceGroup {
  if (["Business input", "Workshop note"].includes(source.sourceType))
    return "sme";
  if (
    [
      "Policy",
      "Regulatory guidance",
      "Architecture standard",
      "Security standard",
      "Data standard",
      "Historical example",
    ].includes(source.sourceType)
  )
    return "reference";
  return "supporting";
}

export function linkedEvidenceItems(
  context: TraceabilityContext,
  documentId: string,
  chunkId?: string,
) {
  const matches = (reference: SourceReference) =>
    reference.documentId === documentId &&
    (!chunkId || reference.chunkId === chunkId);
  return {
    requirements:
      context.document?.requirements.filter((entry) =>
        entry.sourceReferences.some(matches),
      ) ?? [],
    sections:
      context.document?.sections.filter((entry) =>
        entry.sourceReferences.some(matches),
      ) ?? [],
    questions: context.questions.filter((entry) =>
      entry.sourceReferences.some(matches),
    ),
  };
}

/** These IDs refer to the existing deterministic Quality Guide metrics. */
export function requirementQualityCriteria(
  requirement: PRDDocument["requirements"][number],
): string[] {
  return [
    "requirement-traceability",
    "requirement-testability",
    "unsupported-requirements",
    ...(requirement.category === "Functional"
      ? ["acceptance-criteria-coverage"]
      : []),
    ...([
      "Non-functional",
      "Security",
      "Privacy",
      "Operational",
      "Observability",
      "Accessibility",
    ].includes(requirement.category)
      ? ["nfr-category-coverage"]
      : []),
  ];
}

export type InspectableAuditRecord = {
  id: string;
  kind: "event" | "version" | "feedback" | "answer" | "approval";
  actor: string | null;
  timestamp: string;
  version: string | null;
  description: string;
  affectedId: string | null;
  details: Record<string, string | number | boolean | null>;
};

/** Show persisted records, retaining unknown version links rather than guessing. */
export function inspectableAudit(
  project: CanonicalProject,
): InspectableAuditRecord[] {
  const records: InspectableAuditRecord[] = project.auditEvents.map(
    (event) => ({
      id: event.eventId,
      kind: "event",
      actor: recordedActorName(event),
      timestamp: event.timestamp,
      version: event.relatedArtifactVersion,
      description: event.reason,
      affectedId: null,
      details: {
        actorType: event.actorType,
        correlationId: event.correlationId,
        runId: event.runId,
        modelCallId: event.modelCallId,
        ...event.metadata,
      },
    }),
  );
  for (const version of project.prdVersions) {
    records.push({
      id: version.versionId,
      kind: "version",
      actor: recordedVersionActor(project.auditEvents, version),
      timestamp: version.timestamp,
      version: version.version,
      description: version.changeReason,
      affectedId: version.snapshot.documentId,
      details: {
        previousVersionId: version.previousVersionId,
        runId: version.relatedRunId,
      },
    });
  }
  for (const feedback of project.draftFeedback) {
    records.push({
      id: feedback.feedbackId,
      kind: "feedback",
      actor: feedback.actorDisplayName,
      timestamp: feedback.createdAt,
      version:
        project.prdVersions.find(
          (entry) => entry.versionId === feedback.versionId,
        )?.version ?? null,
      description: feedback.comment,
      affectedId: feedback.sectionId,
      details: { rating: feedback.rating, versionId: feedback.versionId },
    });
  }
  const answers = new Map<
    string,
    {
      answer: CanonicalProject["clarificationAnswers"][number];
      versions: Set<string>;
    }
  >();
  for (const answer of project.clarificationAnswers) {
    answers.set(JSON.stringify(answer), { answer, versions: new Set() });
  }
  for (const archive of project.intakeArchives) {
    const version = project.prdVersions.find(
      (entry) => entry.versionId === archive.versionId,
    )?.version;
    for (const answer of archive.clarificationAnswers) {
      const key = JSON.stringify(answer);
      const record = answers.get(key) ?? {
        answer,
        versions: new Set<string>(),
      };
      if (version) record.versions.add(version);
      answers.set(key, record);
    }
  }
  for (const { answer, versions } of answers.values()) {
    records.push({
      id: answer.answerId,
      kind: "answer",
      actor: isActorRole(answer.answeredBy) ? null : answer.answeredBy,
      timestamp: answer.answeredAt,
      version: versions.size ? [...versions].join(", ") : null,
      description: answer.response,
      affectedId: answer.questionId,
      details: { disposition: answer.disposition },
    });
  }
  for (const approval of project.approvals) {
    const versions = project.prdVersions
      .filter(
        (entry) => entry.snapshot.approval?.approvalId === approval.approvalId,
      )
      .map((entry) => entry.version);
    records.push({
      id: approval.approvalId,
      kind: "approval",
      actor: approval.actorDisplayName,
      timestamp: approval.approvedAt,
      version: versions.length ? versions.join(", ") : null,
      description: approval.rationale,
      affectedId: approval.artifactId,
      details: {
        artifactType: approval.artifactType,
        status: approval.status,
        actorId: approval.actorId,
      },
    });
  }
  return records.sort(
    (left, right) =>
      right.timestamp.localeCompare(left.timestamp) ||
      left.id.localeCompare(right.id),
  );
}
