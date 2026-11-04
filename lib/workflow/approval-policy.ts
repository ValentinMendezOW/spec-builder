import type { Approval, CanonicalProject } from "@/lib/schemas";
import { downstreamDeliveryEnabled } from "@/lib/product-scope";
import { isEligibleForTargetedRevision } from "./revision-policy";
import { intakeReconciliationFindings } from "@/lib/validation/intake-reconciliation";

export type ApprovalDecision =
  | { allowed: true }
  | { allowed: false; reasons: string[] };

function noteValue(notes: string | null, label: string): string | undefined {
  const prefix = `${label}:`;
  return (notes ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith(prefix))
    ?.slice(prefix.length)
    .trim();
}

export function configuredBrdReviewer(
  project: CanonicalProject,
): string | undefined {
  return (
    noteValue(project.metadata.notes, "Named requirements reviewer") ??
    noteValue(project.metadata.notes, "Named BA / SME reviewer")
  );
}

export function configuredBrdQualityThreshold(
  project: CanonicalProject,
): number {
  const threshold = Number(
    noteValue(project.metadata.notes, "Domain Quality Guide threshold"),
  );
  return Number.isFinite(threshold) && threshold >= 1 && threshold <= 100
    ? threshold
    : 75;
}

export function evaluatePrdApproval(
  project: CanonicalProject,
): ApprovalDecision {
  const reasons: string[] = [];
  const run = project.workflowRuns.at(-1);
  if (!project.prd) reasons.push("A canonical PRD is required.");
  if (project.intakeBlockers.some((blocker) => blocker.status === "Open"))
    reasons.push(
      "Resolve every Critical intake blocker in a new review cycle before final sign-off. Permission to draft does not resolve those decisions.",
    );
  if (
    intakeReconciliationFindings(project).some(
      (finding) => finding.status === "Open",
    )
  )
    reasons.push(
      "Review and reconcile the latest human intake decisions against this exact draft version before final sign-off.",
    );
  if (run?.state !== "HUMAN_REVIEW" && run?.state !== "BLOCKED") {
    reasons.push(
      "The workflow must be in HUMAN_REVIEW or an explicitly overridden BLOCKED state.",
    );
  }
  if (
    project.reviewFindings.some(
      (finding) => finding.severity === "Critical" && finding.status === "Open",
    )
  ) {
    reasons.push(
      "Open Critical findings must be resolved or explicitly overridden by a human.",
    );
  }
  if (project.reviewFindings.some(isEligibleForTargetedRevision)) {
    reasons.push(
      "Apply the available AI remediation before approving this PRD version.",
    );
  }
  if (!downstreamDeliveryEnabled && project.prd) {
    const threshold = configuredBrdQualityThreshold(project);
    if (!project.qualityReport) {
      reasons.push("Run the Domain Quality Guide before signing off the BRD.");
    } else if (project.qualityReport.compositePercent < threshold) {
      reasons.push(
        `The Domain Quality Guide score must reach ${threshold} before sign-off.`,
      );
    }
    if (
      project.prd.requirements.some(
        (requirement) => requirement.sourceReferences.length === 0,
      )
    ) {
      reasons.push(
        "Every accepted BRD requirement must link to an identified source passage.",
      );
    }
    if (!configuredBrdReviewer(project)) {
      reasons.push(
        "A named App Owner or Product Owner is required for BRD sign-off.",
      );
    }
  }
  return reasons.length === 0 ? { allowed: true } : { allowed: false, reasons };
}

export function assertHumanApproval(approval: Approval): void {
  if (approval.actorType !== "Human")
    throw new Error("Only a human actor can approve an artifact.");
  if (
    !approval.rationale.trim() &&
    approval.artifactType === "Blocker override"
  ) {
    throw new Error("A blocker override requires a rationale.");
  }
}

export function evaluateJiraPublication(
  project: CanonicalProject,
): ApprovalDecision {
  const reasons: string[] = [];
  if (project.prd?.status !== "Approved" || !project.prd.approval) {
    reasons.push("The canonical PRD must have a recorded human approval.");
  }
  if (
    project.reviewFindings.some(
      (finding) => finding.severity === "Critical" && finding.status === "Open",
    )
  ) {
    reasons.push("Open Critical findings block Jira publication.");
  }
  if (
    project.jiraWorkItems.some(
      (item) => item.humanApprovalStatus !== "Approved",
    )
  ) {
    reasons.push(
      "Every Jira work item must be human-approved immediately before publication.",
    );
  }
  return reasons.length === 0 ? { allowed: true } : { allowed: false, reasons };
}
