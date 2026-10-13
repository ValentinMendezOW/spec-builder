import type {
  CanonicalProject,
  ReviewFinding,
  SectionQualityScore,
} from "@/lib/schemas";
import { validateSourceReference } from "@/lib/validation/deterministic-validator";

/** Section ratings are observable checks, never an approval or a model opinion. */
export function calculateSectionQuality(
  project: CanonicalProject,
  findings: readonly ReviewFinding[] = project.reviewFindings,
): SectionQualityScore[] {
  if (!project.prd) return [];
  const prd = project.prd;
  return prd.sections.map((section) => {
    const requirements = prd.requirements.filter((requirement) =>
      section.requirementIds.includes(requirement.requirementId),
    );
    const related = findings.filter(
      (finding) =>
        finding.status === "Open" &&
        (finding.affectedSection
          ?.split(";")
          .some((target) =>
            [
              section.title.toLowerCase(),
              section.sectionId.toLowerCase(),
            ].includes(target.trim().toLowerCase()),
          ) ||
          finding.affectedRequirementIds.some((id) =>
            section.requirementIds.includes(id),
          )),
    );
    const references = [
      ...section.sourceReferences,
      ...requirements.flatMap((requirement) => requirement.sourceReferences),
    ];
    const criteria = [
      {
        label: "Section content is complete",
        passed:
          ["Complete", "Approved"].includes(section.status) &&
          section.content.trim().length > 0,
      },
      {
        label: "Source evidence is present and valid",
        passed:
          references.length > 0 &&
          references.every(
            (reference) =>
              validateSourceReference(project, reference).length === 0,
          ),
      },
      {
        label: "Linked requirements have acceptance criteria",
        passed: requirements.every((requirement) =>
          requirement.acceptanceCriteria.some(
            (criterion) => criterion.statement.trim().length >= 40,
          ),
        ),
      },
      {
        label: "No open contradictions or review findings",
        passed: related.length === 0,
      },
    ];
    const scorePercent = Math.round(
      (criteria.filter((criterion) => criterion.passed).length /
        criteria.length) *
        100,
    );
    return {
      sectionId: section.sectionId,
      title: section.title,
      scorePercent,
      rating:
        scorePercent === 100
          ? "Very good"
          : scorePercent >= 75
            ? "Good"
            : "To be improved",
      criteria,
      relatedFindingIds: related.map((finding) => finding.findingId),
    };
  });
}
