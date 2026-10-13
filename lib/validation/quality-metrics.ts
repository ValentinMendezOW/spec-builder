import type {
  CanonicalProject,
  QualityMetric,
  QualityReport,
  ReviewFinding,
} from "@/lib/schemas";
import { calculateSectionQuality } from "@/lib/validation/section-quality";
import { downstreamDeliveryEnabled } from "@/lib/product-scope";

function metric(
  metricId: string,
  label: string,
  numerator: number,
  denominator: number,
  calculation: string,
  relatedFindingIds: string[] = [],
  blocked = false,
): QualityMetric {
  const ratio = denominator === 0 ? 1 : numerator / denominator;
  return {
    metricId,
    label,
    numerator,
    denominator,
    calculation,
    status: blocked
      ? "Blocked"
      : ratio >= 0.9
        ? "Good"
        : ratio >= 0.6
          ? "Attention"
          : "Blocked",
    relatedFindingIds,
  };
}

export function calculateQualityReport(
  project: CanonicalProject,
  findings: readonly ReviewFinding[] = project.reviewFindings,
): QualityReport {
  const prd = project.prd;
  const generatedAt =
    project.auditEvents.at(-1)?.timestamp ?? project.metadata.updatedAt;
  if (!prd) {
    return {
      reportId: `${project.metadata.projectId}-quality`,
      projectId: project.metadata.projectId,
      generatedAt,
      metrics: [
        metric(
          "required-section-completion",
          "Required-section completion",
          0,
          1,
          "0 completed / 1 required",
          [],
          true,
        ),
      ],
      compositePercent: 0,
      approvalAllowed: false,
      jiraReady: false,
      sectionScores: [],
    };
  }

  const required = prd.sections.filter(
    (section) => section.requirementLevel === "Required",
  );
  const completed = required.filter(
    (section) => section.status !== "Empty" && section.content.trim(),
  ).length;
  const backed = prd.requirements.filter(
    (requirement) => requirement.sourceReferences.length > 0,
  ).length;
  const functional = prd.requirements.filter(
    (requirement) => requirement.category === "Functional",
  );
  const withAcceptance = functional.filter(
    (requirement) => requirement.acceptanceCriteria.length > 0,
  ).length;
  const testable = prd.requirements.filter((requirement) =>
    requirement.acceptanceCriteria.some(
      (criterion) =>
        criterion.statement.trim().length >= 40 &&
        ((criterion.given?.trim() && criterion.when?.trim()) ||
          /\b(?:must|shall|then|verify|returns?|records?)\b/i.test(
            criterion.statement,
          )),
    ),
  ).length;
  const nfrCategories = [
    "Non-functional",
    "Security",
    "Privacy",
    "Operational",
    "Observability",
    "Accessibility",
  ];
  const coveredNfr = nfrCategories.filter((category) =>
    prd.requirements.some((requirement) => requirement.category === category),
  ).length;
  const approved = prd.requirements.filter(
    (requirement) => requirement.humanApprovalStatus === "Approved",
  ).length;
  const validJira = project.jiraWorkItems.filter(
    (item) =>
      item.summary.trim() &&
      (!item.parentExternalId ||
        project.jiraWorkItems.some(
          (parent) => parent.externalId === item.parentExternalId,
        )) &&
      item.sourceRequirementIds.every((id) =>
        prd.requirements.some(
          (requirement) => requirement.requirementId === id,
        ),
      ),
  ).length;
  const openCritical = findings.filter(
    (finding) => finding.status === "Open" && finding.severity === "Critical",
  );
  const openHigh = findings.filter(
    (finding) => finding.status === "Open" && finding.severity === "High",
  );
  const contradictions = findings.filter(
    (finding) =>
      finding.status === "Open" && /contradiction/i.test(finding.category),
  );
  const unsupported = prd.requirements.filter(
    (requirement) =>
      requirement.inference && requirement.sourceReferences.length === 0,
  );

  const metrics = [
    metric(
      "required-section-completion",
      "Required-section completion",
      completed,
      required.length,
      `${completed} non-empty required sections / ${required.length} required sections`,
    ),
    metric(
      "requirement-traceability",
      "Requirement traceability",
      backed,
      prd.requirements.length,
      `${backed} source-backed requirements / ${prd.requirements.length} total requirements`,
      findings
        .filter((item) => /trace|source|unsupported/i.test(item.category))
        .map((item) => item.findingId),
    ),
    metric(
      "acceptance-criteria-coverage",
      "Acceptance-criteria coverage",
      withAcceptance,
      functional.length,
      `${withAcceptance} functional requirements with criteria / ${functional.length} functional requirements`,
      findings
        .filter((item) => /acceptance/i.test(item.category))
        .map((item) => item.findingId),
    ),
    metric(
      "requirement-testability",
      "Requirement testability",
      testable,
      prd.requirements.length,
      `${testable} requirements with observable criteria / ${prd.requirements.length} total requirements`,
      findings
        .filter((item) => /testability|acceptance/i.test(item.category))
        .map((item) => item.findingId),
    ),
    metric(
      "nfr-category-coverage",
      "NFR category coverage",
      coveredNfr,
      nfrCategories.length,
      `${coveredNfr} represented NFR categories / ${nfrCategories.length} tracked categories`,
      findings
        .filter((item) => /NFR/i.test(item.category))
        .map((item) => item.findingId),
    ),
    metric(
      "unresolved-contradictions",
      "Resolved contradictions",
      0,
      contradictions.length,
      `${contradictions.length} unresolved contradictions`,
      contradictions.map((item) => item.findingId),
      contradictions.length > 0,
    ),
    metric(
      "unsupported-requirements",
      "Confirmed source support",
      prd.requirements.length - unsupported.length,
      prd.requirements.length,
      `${unsupported.length} unsupported requirements are visibly marked inferred`,
      findings
        .filter((item) => /unsupported/i.test(item.category))
        .map((item) => item.findingId),
    ),
    metric(
      "critical-findings",
      "Critical findings resolved",
      0,
      openCritical.length,
      `${openCritical.length} open Critical findings`,
      openCritical.map((item) => item.findingId),
      openCritical.length > 0,
    ),
    metric(
      "high-findings",
      "High findings resolved",
      0,
      openHigh.length,
      `${openHigh.length} open High findings`,
      openHigh.map((item) => item.findingId),
      openHigh.length > 0,
    ),
    metric(
      "human-approval-completion",
      "Human-reviewed requirements",
      approved,
      prd.requirements.length,
      `${approved} human-approved requirements / ${prd.requirements.length} requirements`,
    ),
    ...(downstreamDeliveryEnabled
      ? [
          metric(
            "jira-readiness",
            "Jira readiness",
            validJira,
            project.jiraWorkItems.length,
            `${validJira} structurally valid work items / ${project.jiraWorkItems.length} work items`,
            findings
              .filter((item) => /jira/i.test(item.category))
              .map((item) => item.findingId),
            openCritical.length > 0,
          ),
        ]
      : []),
  ];

  const ratioMetrics = metrics.filter(
    (item) =>
      item.denominator > 0 &&
      ![
        "unresolved-contradictions",
        "critical-findings",
        "high-findings",
        "human-approval-completion",
      ].includes(item.metricId),
  );
  const compositePercent = Math.round(
    (ratioMetrics.reduce(
      (total, item) => total + item.numerator / item.denominator,
      0,
    ) /
      Math.max(ratioMetrics.length, 1)) *
      100,
  );
  const jiraReady =
    openCritical.length === 0 &&
    validJira === project.jiraWorkItems.length &&
    prd.status === "Approved";
  const parsedThreshold = Number(
    /(?:^|\n)Domain Quality Guide threshold:\s*(\d{1,3})/i.exec(
      project.metadata.notes,
    )?.[1] ?? 75,
  );
  const configuredThreshold =
    Number.isFinite(parsedThreshold) &&
    parsedThreshold >= 1 &&
    parsedThreshold <= 100
      ? parsedThreshold
      : 75;
  const brdApprovalAllowed =
    backed === prd.requirements.length &&
    compositePercent >= configuredThreshold;
  if (!downstreamDeliveryEnabled) {
    metrics.push(
      metric(
        "domain-quality-guide-threshold",
        "Domain Quality Guide threshold",
        compositePercent,
        100,
        `${compositePercent} composite score / ${configuredThreshold} minimum required for sign-off`,
        [],
        compositePercent < configuredThreshold,
      ),
    );
  }

  return {
    reportId: `${project.metadata.projectId}-quality`,
    projectId: project.metadata.projectId,
    generatedAt,
    metrics,
    compositePercent,
    approvalAllowed:
      openCritical.length === 0 &&
      (downstreamDeliveryEnabled || brdApprovalAllowed),
    jiraReady,
    sectionScores: calculateSectionQuality(project, findings),
  };
}
