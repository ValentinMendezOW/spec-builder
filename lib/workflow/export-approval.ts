import {
  CanonicalProjectSchema,
  type CanonicalProject,
  type ExportApprovalDecision,
} from "@/lib/schemas";
import { intakeReconciliationFindings } from "@/lib/validation/intake-reconciliation";

/** Bind downloads to the exact document snapshot a person approved. */
export function evaluateCanonicalExportApproval(
  raw: CanonicalProject,
): ExportApprovalDecision {
  const parsed = CanonicalProjectSchema.safeParse(raw);
  if (!parsed.success)
    return {
      allowed: false,
      reason: "The project does not match the canonical contract.",
    };
  const project = parsed.data;
  if (project.intakeBlockers.some((blocker) => blocker.status === "Open"))
    return {
      allowed: false,
      reason:
        "Unresolved Critical intake decisions block final exports; permission to draft is not final approval.",
    };
  if (
    intakeReconciliationFindings(project).some(
      (finding) => finding.status === "Open",
    )
  )
    return {
      allowed: false,
      reason:
        "The current draft still requires human reconciliation of its recorded intake decisions.",
    };
  const prd = project.prd;
  if (!prd || prd.status !== "Approved")
    return {
      allowed: false,
      reason:
        "Approve the current document version before downloading exports.",
    };
  const approval = prd.approval;
  if (
    !approval ||
    approval.actorType !== "Human" ||
    approval.status !== "Approved" ||
    approval.artifactType !== "PRD" ||
    approval.projectId !== project.metadata.projectId ||
    prd.projectId !== project.metadata.projectId ||
    approval.artifactId !== prd.documentId
  )
    return {
      allowed: false,
      reason: "A matching human approval is required for the current document.",
    };
  if (
    !project.approvals.some(
      (record) => JSON.stringify(record) === JSON.stringify(approval),
    )
  )
    return {
      allowed: false,
      reason:
        "The document approval is missing from the project's recorded decisions.",
    };
  if (
    !project.prdVersions.some(
      (version) =>
        version.projectId === project.metadata.projectId &&
        version.version === prd.version &&
        version.snapshot.documentId === prd.documentId &&
        JSON.stringify(version.snapshot) === JSON.stringify(prd),
    )
  )
    return {
      allowed: false,
      reason:
        "The current document differs from its approved version snapshot. Review and approve the changed version first.",
    };
  if (
    !project.qualityReport ||
    project.qualityReport.projectId !== project.metadata.projectId ||
    !project.qualityReport.approvalAllowed ||
    project.reviewFindings.some(
      (finding) => finding.status === "Open" && finding.severity === "Critical",
    )
  )
    return {
      allowed: false,
      reason:
        "The current document must have a passing quality review with no open Critical findings.",
    };
  return {
    allowed: true,
    reason:
      "The current document matches its recorded human approval and quality review.",
  };
}

export function assertCanonicalExportApproval(project: CanonicalProject): void {
  const decision = evaluateCanonicalExportApproval(project);
  if (!decision.allowed)
    throw Object.assign(new Error(decision.reason), { code: "FORBIDDEN" });
}
