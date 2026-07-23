import type { ReviewFinding } from "@/lib/schemas";

export function isEligibleForTargetedRevision(finding: ReviewFinding): boolean {
  return (
    finding.status === "Open" &&
    !finding.humanJudgmentRequired &&
    (finding.affectedRequirementIds.length > 0 ||
      Boolean(finding.affectedSection?.trim())) &&
    ["Critical", "High", "Medium"].includes(finding.severity)
  );
}
