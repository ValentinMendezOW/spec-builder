import type { CanonicalProject } from "@/lib/schemas";
import type { WorkspaceGap } from "@/lib/ux/workspace-schema";

/** Only an explicitly linked participant is named. A role match is not attendance. */
export function gapResponsibility(
  project: CanonicalProject,
  gap: WorkspaceGap,
) {
  const question =
    gap.target.kind === "question"
      ? project.clarificationQuestions.find(
          (entry) => entry.questionId === gap.target.id,
        )
      : undefined;
  const participantId =
    gap.target.kind === "stakeholder" ? gap.target.id : question?.stakeholderId;
  const participant = participantId
    ? project.stakeholderInputs.find(
        (entry) => entry.stakeholderId === participantId,
      )
    : undefined;
  return {
    name: participant?.name ?? null,
    role: participant?.targetRole ?? question?.targetRole ?? null,
    participantId: participant?.stakeholderId ?? null,
    references: question?.sourceReferences ?? [],
  };
}
