import { createHash } from "node:crypto";
import type { CanonicalProject, ReviewFinding } from "@/lib/schemas";

function reviewedDraftVersion(project: CanonicalProject): string {
  const prd = project.prd!;
  if (prd.status !== "Approved" || !prd.approval) return prd.version;
  const approved = project.prdVersions.findLast(
    (version) =>
      version.version === prd.version &&
      version.projectId === project.metadata.projectId &&
      JSON.stringify(version.snapshot) === JSON.stringify(prd),
  );
  const draft = project.prdVersions.find(
    (version) => version.versionId === approved?.previousVersionId,
  );
  if (
    !draft ||
    draft.projectId !== project.metadata.projectId ||
    draft.snapshot.projectId !== project.metadata.projectId ||
    draft.snapshot.documentId !== prd.documentId ||
    draft.snapshot.status === "Approved" ||
    !project.approvals.some(
      (approval) => JSON.stringify(approval) === JSON.stringify(prd.approval),
    )
  )
    return prd.version;
  // Only the server's documented approval changes may differ from the reviewed
  // immutable predecessor. Any source, prose, decision or requirement edit fails.
  const expected = structuredClone(draft.snapshot);
  expected.version = prd.version;
  expected.status = "Approved";
  expected.approval = structuredClone(prd.approval);
  expected.updatedAt = prd.updatedAt;
  for (const section of expected.sections)
    if (section.content.trim()) section.status = "Approved";
  for (const requirement of expected.requirements) {
    if (requirement.status === "Rejected") continue;
    requirement.status = "Confirmed";
    requirement.reviewStatus = "Reviewed";
    requirement.humanApprovalStatus = "Approved";
    for (const criterion of requirement.acceptanceCriteria)
      criterion.reviewStatus = "Reviewed";
  }
  return JSON.stringify(expected) === JSON.stringify(prd)
    ? draft.version
    : prd.version;
}

/** A new human intake decision must be checked against the exact current draft. */
export function intakeReconciliationFindings(
  project: CanonicalProject,
): ReviewFinding[] {
  if (!project.prd) return [];
  return project.intakeBlockers.flatMap((blocker) => {
    const resolution = blocker.resolutions.at(-1);
    if (blocker.status !== "Resolved" || !resolution?.artifactVersion)
      return [];
    const findingId = `finding-intake-reconciliation-${createHash("sha256")
      .update(
        JSON.stringify([
          blocker.blockerId,
          resolution.resolutionId,
          reviewedDraftVersion(project),
        ]),
      )
      .digest("hex")
      .slice(0, 40)}`;
    const reviewed = project.approvals.some(
      (approval) =>
        approval.projectId === project.metadata.projectId &&
        approval.artifactType === "Blocker override" &&
        approval.artifactId === findingId &&
        approval.status === "Overridden" &&
        approval.actorType === "Human" &&
        Date.parse(approval.approvedAt) >= Date.parse(resolution.resolvedAt),
    );
    return [
      {
        findingId,
        severity: "Critical" as const,
        category: "Intake decision reconciliation",
        affectedSection: "Business context and scope",
        affectedRequirementIds: [],
        explanation: `The human resolution of “${blocker.description}” requires reconciliation with draft ${project.prd!.version}. Recording the decision did not update the document prose.`,
        evidence: [
          blocker.description,
          resolution.response,
          resolution.evidence,
        ],
        proposedRemediation:
          "Review and edit the affected draft content as needed, run the quality review, then explicitly confirm this exact version reflects the recorded human decision before final sign-off.",
        humanJudgmentRequired: true,
        source: "Deterministic" as const,
        status: reviewed ? ("Overridden" as const) : ("Open" as const),
      },
    ];
  });
}
