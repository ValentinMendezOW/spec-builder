import {
  CanonicalProjectSchema,
  type CanonicalProject,
  type Requirement,
  type RequirementCategory,
  type ReviewFinding,
  type SourceReference,
} from "@/lib/schemas";
import { isTransitionAllowed } from "@/lib/workflow/state-machine";
import brdStandardTemplate from "@/config/templates/brd-standard-v1.json";
import prdStandardTemplate from "@/config/templates/prd-standard-v1.json";
import { intakeReconciliationFindings } from "@/lib/validation/intake-reconciliation";
const mandatoryLanguage =
  /\b(?:must|shall|is required to|debe|debera|deberan)\b/;
const placeholderLanguage = /\b(?:TODO|TBD|FIXME|lorem ipsum|placeholder)\b/i;

const requirementPrefixes: Record<RequirementCategory, string> = {
  Functional: "FUN",
  "Non-functional": "NFR",
  Data: "DAT",
  Integration: "INT",
  Security: "SEC",
  Privacy: "PRV",
  "Regulatory or control": "CTL",
  Operational: "OPS",
  Observability: "OBS",
  Accessibility: "ACC",
};

export type CanonicalInputValidation =
  | { valid: true; project: CanonicalProject; findings: ReviewFinding[] }
  | { valid: false; project: null; findings: ReviewFinding[] };

function finding(
  findingId: string,
  severity: ReviewFinding["severity"],
  category: string,
  explanation: string,
  remediation: string,
  affectedRequirementIds: string[] = [],
  affectedSection: string | null = null,
  evidence: string[] = [],
): ReviewFinding {
  return {
    findingId,
    severity,
    category,
    affectedSection,
    affectedRequirementIds,
    explanation,
    evidence,
    proposedRemediation: remediation,
    humanJudgmentRequired: false,
    source: "Deterministic",
    status: "Open",
  };
}

export function normalizeRequirementText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function sectionTitleKey(value: string): string {
  return normalizeRequirementText(value)
    .split(" ")
    .filter((token) => token !== "and")
    .sort()
    .join(" ");
}

export function generateRequirementId(
  category: RequirementCategory,
  sequence: number,
): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 999) {
    throw new RangeError(
      "Requirement sequence must be an integer from 1 to 999.",
    );
  }
  return `REQ-${requirementPrefixes[category]}-${String(sequence).padStart(3, "0")}`;
}

export function findDuplicateRequirements(
  requirements: readonly Requirement[],
): string[][] {
  const groups = new Map<string, string[]>();
  for (const requirement of requirements) {
    const normalized = normalizeRequirementText(
      requirement.requirementStatement,
    );
    groups.set(normalized, [
      ...(groups.get(normalized) ?? []),
      requirement.requirementId,
    ]);
  }
  return [...groups.values()].filter((ids) => ids.length > 1);
}

export function validateSourceReference(
  project: Pick<CanonicalProject, "sources">,
  reference: SourceReference,
): string[] {
  const issues: string[] = [];
  const document = project.sources.find(
    (source) => source.documentId === reference.documentId,
  );
  if (!document) return [`Unknown source document ${reference.documentId}.`];
  const chunk = document.chunks.find(
    (candidate) => candidate.chunkId === reference.chunkId,
  );
  if (!chunk)
    return [
      `Unknown source chunk ${reference.chunkId} in ${reference.documentId}.`,
    ];
  if (!document.included)
    issues.push(`Source document ${reference.documentId} is excluded.`);
  if (chunk.documentId !== document.documentId)
    issues.push(`Chunk ${chunk.chunkId} belongs to a different document.`);
  if (
    reference.pageNumber !== null &&
    reference.pageNumber !== chunk.pageNumber
  ) {
    issues.push(
      `Page ${reference.pageNumber} is not recorded for chunk ${reference.chunkId}.`,
    );
  }
  if (reference.sourceAuthority !== document.authority) {
    issues.push(
      `Authority for ${reference.documentId} does not match the stored source.`,
    );
  }
  const evidence = normalizeRequirementText(reference.shortEvidenceSnippet);
  const sourceText = normalizeRequirementText(chunk.text);
  if (!evidence || !sourceText.includes(evidence)) {
    issues.push(
      `Evidence snippet is not present in chunk ${reference.chunkId}.`,
    );
  }
  return issues;
}

export function validateCanonicalInput(
  value: unknown,
): CanonicalInputValidation {
  const parsed = CanonicalProjectSchema.safeParse(value);
  if (parsed.success) {
    return {
      valid: true,
      project: parsed.data,
      findings: validateCanonicalProject(parsed.data),
    };
  }
  const evidence = parsed.error.issues
    .slice(0, 20)
    .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`);
  return {
    valid: false,
    project: null,
    findings: [
      finding(
        "schema-invalid",
        "Critical",
        "Schema validity",
        "The canonical project does not satisfy the strict runtime schema.",
        "Reject the payload and correct the reported schema paths before saving it.",
        [],
        null,
        evidence,
      ),
    ],
  };
}

export function validateCanonicalProject(
  project: CanonicalProject,
): ReviewFinding[] {
  const findings: ReviewFinding[] = intakeReconciliationFindings(project);
  const prd = project.prd;
  if (!prd) {
    return [
      finding(
        "prd-missing",
        "Critical",
        "Completeness",
        "No canonical PRD is available.",
        "Generate and validate a canonical PRD before review or export.",
      ),
    ];
  }

  const template =
    prd.templateId === brdStandardTemplate.templateId
      ? brdStandardTemplate
      : prdStandardTemplate;
  const artifactName =
    template.templateId === brdStandardTemplate.templateId ? "BRD" : "PRD";
  const requiredTemplateSections = template.sections.filter(
    (section) => section.requirementLevel === "required",
  );
  const sectionsById = new Map(
    prd.sections.map((section) => [section.sectionId, section]),
  );
  const sectionsByTitle = new Map(
    prd.sections.map((section) => [sectionTitleKey(section.title), section]),
  );
  const matchedRequiredSectionIds = new Set<string>();
  for (const configuredSection of requiredTemplateSections) {
    const section =
      sectionsById.get(configuredSection.id) ??
      sectionsByTitle.get(sectionTitleKey(configuredSection.title));
    if (!section) {
      findings.push(
        finding(
          `section-missing-${configuredSection.id}`,
          "Critical",
          "Required section",
          `Configured required ${artifactName} section '${configuredSection.title}' is missing.`,
          "Add the configured section before approval; unavailable information must remain explicit in its content.",
          [],
          configuredSection.title,
          [`Template ${template.templateId} marks this section required.`],
        ),
      );
      continue;
    }
    matchedRequiredSectionIds.add(section.sectionId);
    if (section.status === "Empty" || !section.content.trim()) {
      findings.push(
        finding(
          `section-empty-${configuredSection.id}`,
          "Critical",
          "Required section",
          `Configured required ${artifactName} section '${configuredSection.title}' is empty.`,
          "Provide reviewable content or keep approval blocked until the required information is available.",
          section.requirementIds,
          section.title,
          [`Template ${template.templateId} marks this section required.`],
        ),
      );
    }
  }

  for (const section of prd.sections) {
    if (
      !matchedRequiredSectionIds.has(section.sectionId) &&
      ["Complete", "Approved"].includes(section.status) &&
      !section.content.trim()
    ) {
      findings.push(
        finding(
          `section-empty-${section.sectionId}`,
          "High",
          "Hidden gap",
          `Section '${section.title}' is marked ${section.status} but is empty.`,
          "Mark it Empty/Draft or provide reviewed content.",
          [],
          section.title,
        ),
      );
    }
  }

  const citedArtifacts: Array<{
    kind: string;
    id: string;
    label: string;
    affectedRequirementIds: string[];
    affectedSection: string | null;
    references: SourceReference[];
  }> = [
    ...prd.sections.map((section) => ({
      kind: "section",
      id: section.sectionId,
      label: `Section '${section.title}'`,
      affectedRequirementIds: section.requirementIds,
      affectedSection: section.title,
      references: section.sourceReferences,
    })),
    ...prd.objectives.map((objective) => ({
      kind: "objective",
      id: objective.objectiveId,
      label: `Objective '${objective.objectiveId}'`,
      affectedRequirementIds: [],
      affectedSection: "Objectives and measurable outcomes",
      references: objective.sourceReferences,
    })),
    ...prd.userJourneys.map((journey) => ({
      kind: "journey",
      id: journey.journeyId,
      label: `User journey '${journey.name}'`,
      affectedRequirementIds: [],
      affectedSection: "User journeys",
      references: journey.sourceReferences,
    })),
    ...prd.dependencies.map((dependency) => ({
      kind: "dependency",
      id: dependency.dependencyId,
      label: `Dependency '${dependency.title}'`,
      affectedRequirementIds: [],
      affectedSection: "Dependencies",
      references: dependency.sourceReferences,
    })),
    ...prd.decisions.map((decision) => ({
      kind: "decision",
      id: decision.decisionId,
      label: `Decision '${decision.title}'`,
      affectedRequirementIds: [],
      affectedSection: "Decisions",
      references: decision.sourceReferences,
    })),
  ];
  for (const artifact of citedArtifacts) {
    for (const [index, reference] of artifact.references.entries()) {
      const issues = validateSourceReference(project, reference);
      if (!issues.length) continue;
      findings.push(
        finding(
          `invalid-source-${artifact.kind}-${artifact.id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${index + 1}`,
          "Critical",
          "Source reference",
          `${artifact.label} contains an invalid or fabricated source reference.`,
          "Select an existing included source chunk and quote only evidence present in that chunk.",
          artifact.affectedRequirementIds,
          artifact.affectedSection,
          issues,
        ),
      );
    }
  }

  const seenIds = new Set<string>();
  for (const requirement of prd.requirements) {
    if (seenIds.has(requirement.requirementId)) {
      findings.push(
        finding(
          `duplicate-id-${requirement.requirementId.toLowerCase()}`,
          "Critical",
          "Requirement ID",
          `Requirement ID ${requirement.requirementId} is not unique.`,
          "Assign one stable unique ID to each atomic requirement.",
          [requirement.requirementId],
        ),
      );
    }
    seenIds.add(requirement.requirementId);

    if (!/^REQ-[A-Z]{2,4}-\d{3}$/.test(requirement.requirementId)) {
      findings.push(
        finding(
          `invalid-id-${requirement.requirementId.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          "High",
          "Requirement ID",
          `Requirement ID ${requirement.requirementId} does not follow the stable convention.`,
          "Use REQ-<CATEGORY>-<three digit sequence>.",
          [requirement.requirementId],
        ),
      );
    }

    if (
      requirement.category === "Functional" &&
      requirement.acceptanceCriteria.length === 0
    ) {
      findings.push(
        finding(
          `acceptance-missing-${requirement.requirementId.toLowerCase()}`,
          "High",
          "Acceptance criteria",
          `${requirement.requirementId} has no acceptance criteria.`,
          "Add observable, testable acceptance criteria.",
          [requirement.requirementId],
          "Functional requirements",
        ),
      );
    }

    const normalizedStatement = normalizeRequirementText(
      requirement.requirementStatement,
    );
    if (
      requirement.status !== "Rejected" &&
      mandatoryLanguage.test(normalizedStatement) &&
      !requirement.acceptanceCriteria.some(
        (criterion) => !placeholderLanguage.test(criterion.statement),
      )
    ) {
      findings.push(
        finding(
          `mandatory-acceptance-${requirement.requirementId.toLowerCase()}`,
          "Critical",
          "Non-negotiable requirement",
          `${requirement.requirementId} uses mandatory language but has no reviewable acceptance criterion.`,
          "Add at least one concrete, non-placeholder acceptance criterion before approval.",
          [requirement.requirementId],
        ),
      );
    }

    if (requirement.sourceReferences.length === 0 && !requirement.inference) {
      findings.push(
        finding(
          `unsupported-unmarked-${requirement.requirementId.toLowerCase()}`,
          "Critical",
          "Traceability",
          `${requirement.requirementId} has no source reference and is not marked inferred.`,
          "Add a valid stored source reference or mark the requirement inferred for human confirmation.",
          [requirement.requirementId],
        ),
      );
    }
    if (
      requirement.humanApprovalStatus === "Approved" &&
      requirement.status === "Unresolved"
    ) {
      findings.push(
        finding(
          `approved-unresolved-${requirement.requirementId.toLowerCase()}`,
          "Critical",
          "Approval integrity",
          `${requirement.requirementId} is both unresolved and approved.`,
          "Resolve or reject the inference before approving it.",
          [requirement.requirementId],
        ),
      );
    }

    for (const [index, reference] of requirement.sourceReferences.entries()) {
      const issues = validateSourceReference(project, reference);
      if (issues.length) {
        findings.push(
          finding(
            `invalid-source-${requirement.requirementId.toLowerCase()}-${index + 1}`,
            "Critical",
            "Source reference",
            `${requirement.requirementId} contains an invalid or fabricated source reference.`,
            "Select an existing included source chunk and quote only evidence present in that chunk.",
            [requirement.requirementId],
            null,
            issues,
          ),
        );
      }
    }

    const searchable = `${requirement.title} ${requirement.requirementStatement} ${requirement.rationale}`;
    if (placeholderLanguage.test(searchable)) {
      findings.push(
        finding(
          `placeholder-${requirement.requirementId.toLowerCase()}`,
          "High",
          "Hidden gap",
          `${requirement.requirementId} contains an unresolved placeholder.`,
          "Replace it with explicit content or a visible open question.",
          [requirement.requirementId],
        ),
      );
    }
  }

  for (const group of findDuplicateRequirements(prd.requirements)) {
    findings.push(
      finding(
        `duplicate-requirement-${group.join("-").toLowerCase()}`,
        "High",
        "Duplicate requirement",
        `Requirements ${group.join(", ")} have identical normalized statements.`,
        "Keep one canonical atomic requirement and preserve mappings in the change log.",
        group,
      ),
    );
  }

  const requirementIds = new Set(
    prd.requirements.map((requirement) => requirement.requirementId),
  );
  const dependencyIds = new Set(
    prd.dependencies.map((dependency) => dependency.dependencyId),
  );
  const riskIds = new Set(prd.risks.map((risk) => risk.riskId));
  const openQuestionIds = new Set(
    prd.openQuestions.map((question) => question.openQuestionId),
  );
  const addDanglingReference = (
    ownerId: string,
    referenceType: string,
    missingIds: string[],
    affectedRequirementIds: string[] = [],
  ) => {
    if (!missingIds.length) return;
    findings.push(
      finding(
        `dangling-${referenceType.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${ownerId.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        "Critical",
        "Reference integrity",
        `${ownerId} contains unknown ${referenceType} references: ${missingIds.join(", ")}.`,
        "Use only identifiers present in the same canonical PRD.",
        affectedRequirementIds,
      ),
    );
  };
  for (const section of prd.sections) {
    addDanglingReference(
      section.sectionId,
      "requirement",
      section.requirementIds.filter((id) => !requirementIds.has(id)),
      section.requirementIds.filter((id) => requirementIds.has(id)),
    );
  }
  for (const requirement of prd.requirements) {
    addDanglingReference(
      requirement.requirementId,
      "dependency",
      requirement.dependencies.filter((id) => !dependencyIds.has(id)),
      [requirement.requirementId],
    );
    addDanglingReference(
      requirement.requirementId,
      "risk",
      requirement.relatedRisks.filter((id) => !riskIds.has(id)),
      [requirement.requirementId],
    );
    addDanglingReference(
      requirement.requirementId,
      "open-question",
      requirement.openQuestions.filter((id) => !openQuestionIds.has(id)),
      [requirement.requirementId],
    );
  }
  for (const question of prd.openQuestions) {
    addDanglingReference(
      question.openQuestionId,
      "affected-requirement",
      question.affectedRequirementIds.filter((id) => !requirementIds.has(id)),
      question.affectedRequirementIds.filter((id) => requirementIds.has(id)),
    );
  }

  const jiraIds = new Set(project.jiraWorkItems.map((item) => item.externalId));
  for (const item of project.jiraWorkItems) {
    if (!item.summary.trim()) {
      findings.push(
        finding(
          `jira-summary-${item.externalId.toLowerCase()}`,
          "Critical",
          "Jira structure",
          `${item.externalId} has an empty Summary.`,
          "Provide a concise non-empty Summary before export.",
        ),
      );
    }
    if (item.parentExternalId && !jiraIds.has(item.parentExternalId)) {
      findings.push(
        finding(
          `jira-parent-${item.externalId.toLowerCase()}`,
          "Critical",
          "Jira structure",
          `${item.externalId} references unknown parent ${item.parentExternalId}.`,
          "Reference an existing Epic/Story temporary ID or remove the parent.",
        ),
      );
    }
    addDanglingReference(
      item.externalId,
      "source-requirement",
      item.sourceRequirementIds.filter((id) => !requirementIds.has(id)),
      item.sourceRequirementIds.filter((id) => requirementIds.has(id)),
    );
  }

  for (const run of project.workflowRuns) {
    for (const transition of run.transitions) {
      if (!isTransitionAllowed(transition.previousState, transition.newState)) {
        findings.push(
          finding(
            `workflow-invalid-${transition.transitionId.toLowerCase()}`,
            "Critical",
            "Workflow integrity",
            `${transition.transitionId} records a prohibited ${transition.previousState} -> ${transition.newState} transition.`,
            "Reject the transition and use the inspectable state policy.",
          ),
        );
      }
    }
  }

  const unsafeApproval = [
    ...project.approvals,
    ...(prd.approval ? [prd.approval] : []),
  ].find(
    (approval) => (approval as { actorType?: string }).actorType !== "Human",
  );
  if (unsafeApproval) {
    findings.push(
      finding(
        "model-generated-approval",
        "Critical",
        "Approval integrity",
        "An approval was not recorded by a human actor.",
        "Remove the approval and require an explicit authorized human action.",
      ),
    );
  }

  return findings;
}
