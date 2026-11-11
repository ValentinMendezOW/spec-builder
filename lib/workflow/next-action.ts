import type { CanonicalProject, WorkflowState } from "@/lib/schemas";
import type { UiLanguage } from "@/lib/ux/language";
import type {
  WorkspaceState,
  WorkspaceTarget,
} from "@/lib/ux/workspace-schema";
import { isEligibleForTargetedRevision } from "@/lib/workflow/revision-policy";

type NextActionId =
  | "add-sources"
  | "analyze-sources"
  | "answer-questions"
  | "resolve-conflict"
  | "generate-document"
  | "review-document"
  | "apply-corrections"
  | "review-human-finding"
  | "route-human-review"
  | "prepare-human-review"
  | "review-quality"
  | "review-approval"
  | "prepare-exports"
  | "view-exports"
  | "recover-discovery"
  | "recover-draft"
  | "wait-for-operation";

type Destination = {
  id: NextActionId;
  view: "sources" | "readiness" | "quality-review" | "exports";
  stage: WorkspaceState["currentStage"];
  target?: WorkspaceTarget;
};

export type NextWorkflowAction = Destination &
  (
    | {
        kind: "execute";
        action:
          | "analyze-readiness"
          | "generate-prd"
          | "run-review"
          | "revise-prd"
          | "request-human-review"
          | "export";
        findingIds?: string[];
      }
    | { kind: "navigate" }
    | { kind: "wait" }
  );

const activeStates: readonly WorkflowState[] = [
  "GENERATING",
  "MODEL_REVIEW",
  "REVISING",
];
const reviewableStates: readonly WorkflowState[] = [
  "GENERATED",
  "DETERMINISTIC_VALIDATION",
  "HUMAN_REVIEW",
  "REVISION_REQUIRED",
  "FINAL_VALIDATION",
  "BLOCKED",
];

/**
 * A navigation/CTA projection of the saved workflow and its validated workspace.
 * It never changes state. The ordinary API actions still enforce every gate.
 * Kept client-safe so all shells can share this decision without reimplementing it.
 */
export function nextWorkflowAction(
  project: CanonicalProject,
  workspace: WorkspaceState,
): NextWorkflowAction {
  const run = project.workflowRuns.at(-1);
  const state = run?.state ?? "DRAFT_INTAKE";
  const hasDocument = Boolean(project.prd);

  if (activeStates.includes(state))
    return {
      kind: "wait",
      id: "wait-for-operation",
      view: hasDocument ? "quality-review" : "readiness",
      stage: hasDocument ? "quality" : "drafting",
    };

  // A failed run needs an explicit recovery choice, never an implicit retry.
  if (state === "FAILED")
    return {
      kind: "navigate",
      id: hasDocument ? "recover-draft" : "recover-discovery",
      view: hasDocument ? "quality-review" : "readiness",
      stage: hasDocument ? "quality" : "discovery",
    };

  if (
    workspace.exportDecision.allowed &&
    !workspace.stages.some(
      (stage) => stage.id === "export" && stage.status === "complete",
    ) &&
    ["APPROVED", "JIRA_DRY_RUN", "JIRA_PUBLISHED"].includes(state)
  )
    return {
      kind: "execute",
      id: "prepare-exports",
      action: "export",
      view: "exports",
      stage: "export",
    };

  if (workspace.exportDecision.allowed)
    return {
      kind: "navigate",
      id: "view-exports",
      view: "exports",
      stage: "export",
    };

  if (!hasDocument) {
    const sourceGap = workspace.draftPrerequisites.find(
      (gap) => gap.kind === "source",
    );
    if (sourceGap)
      return {
        kind: "navigate",
        id: "add-sources",
        view: "sources",
        stage: "discovery",
        target: sourceGap.target,
      };
    if (
      !project.readiness &&
      (state === "DRAFT_INTAKE" || state === "SOURCES_INGESTED")
    )
      return {
        kind: "execute",
        id: "analyze-sources",
        action: "analyze-readiness",
        view: "readiness",
        stage: "discovery",
      };
    // The existing projection includes exact-context permission to draft with
    // unresolved blockers. Such permission never becomes approval permission.
    if (workspace.draftAllowed && state === "READY_TO_GENERATE")
      return {
        kind: "execute",
        id: "generate-document",
        action: "generate-prd",
        view: "readiness",
        stage: "drafting",
      };
    const gap =
      workspace.draftPrerequisites.find(
        (candidate) => candidate.kind === "conflict",
      ) ??
      workspace.draftPrerequisites.find(
        (candidate) => candidate.kind === "question",
      );
    return {
      kind: "navigate",
      id: gap?.kind === "conflict" ? "resolve-conflict" : "answer-questions",
      view: "readiness",
      stage: "discovery",
      ...(gap ? { target: gap.target } : {}),
    };
  }

  // A status label alone is not an export approval. Never rerun a model against
  // a locked document if its exact-version approval has become invalid.
  if (project.prd?.approval || project.prd?.status === "Approved")
    return {
      kind: "navigate",
      id: "review-approval",
      view: "quality-review",
      stage: "approval",
    };

  const conflict = workspace.approvalBlockers.find(
    (gap) => gap.kind === "conflict",
  );
  if (conflict)
    return {
      kind: "navigate",
      id: "resolve-conflict",
      view: "readiness",
      stage: "discovery",
      target: conflict.target,
    };

  if (
    workspace.quality.status !== "reviewed" &&
    reviewableStates.includes(state)
  )
    return {
      kind: "execute",
      id: "review-document",
      action: "run-review",
      view: "quality-review",
      stage: "quality",
    };

  const findingIds = project.reviewFindings
    .filter(isEligibleForTargetedRevision)
    .map((finding) => finding.findingId);
  // Older saved examples may contain fixable findings while already in human
  // review. Reuse the normal review route to enter the revision state; a direct
  // revision is not valid from HUMAN_REVIEW.
  if (findingIds.length && state === "HUMAN_REVIEW")
    return {
      kind: "execute",
      id: "review-document",
      action: "run-review",
      view: "quality-review",
      stage: "quality",
    };
  if (
    findingIds.length &&
    state === "REVISION_REQUIRED" &&
    (run?.revisionCount ?? 0) < 2
  )
    return {
      kind: "execute",
      id: "apply-corrections",
      action: "revise-prd",
      findingIds,
      view: "quality-review",
      stage: "quality",
    };

  const humanFinding = project.reviewFindings.find(
    (finding) => finding.status === "Open" && finding.humanJudgmentRequired,
  );
  // Recording the final finding does not itself update the workflow state.
  // Enter the existing human-review state without rerunning a completed review
  // or recording an approval.
  if (
    !humanFinding &&
    !findingIds.length &&
    (state === "REVISION_REQUIRED" ||
      state === "FINAL_VALIDATION" ||
      state === "BLOCKED")
  )
    return {
      kind: "execute",
      id: "prepare-human-review",
      action: "request-human-review",
      view: "quality-review",
      stage: "quality",
    };
  // The existing revision endpoint turns an exhausted correction pass into an
  // audited human handoff without calling the model. Merely opening the quality
  // screen here leaves these findings in a state nobody can confirm.
  if (
    !humanFinding &&
    findingIds.length &&
    state === "REVISION_REQUIRED" &&
    (run?.revisionCount ?? 0) >= 2
  )
    return {
      kind: "execute",
      id: "route-human-review",
      action: "revise-prd",
      findingIds,
      view: "quality-review",
      stage: "quality",
    };
  if (!humanFinding && workspace.approvalReady)
    return {
      kind: "navigate",
      id: "review-approval",
      view: "quality-review",
      stage: "approval",
    };
  // A blocking missing citation or section must take precedence over optional
  // quality recommendations. Prefer its concrete editor/decision destination.
  const approvalTarget =
    workspace.approvalBlockers.find((gap) => gap.target.kind !== "quality")
      ?.target ?? workspace.approvalBlockers[0]?.target;
  const qualityTarget = approvalTarget ?? workspace.quality.actions[0]?.target;
  return {
    kind: "navigate",
    id: humanFinding ? "review-human-finding" : "review-quality",
    view: "quality-review",
    stage: "quality",
    ...(humanFinding
      ? { target: { kind: "finding" as const, id: humanFinding.findingId } }
      : qualityTarget
        ? { target: qualityTarget }
        : {}),
  };
}

/** UI language changes labels only; the document's output language is independent. */
export function nextWorkflowActionLabel(
  action: NextWorkflowAction,
  language: UiLanguage,
  artifactLabel: string,
): string {
  const labels: Record<NextActionId, readonly [string, string]> = {
    "add-sources": ["Add sources", "Agregar fuentes"],
    "analyze-sources": ["Analyze sources", "Analizar fuentes"],
    "answer-questions": [
      "Review discovery answers",
      "Revisar respuestas de descubrimiento",
    ],
    "resolve-conflict": [
      "Resolve the pending decision",
      "Resolver la decisión pendiente",
    ],
    "generate-document": [
      `Generate ${artifactLabel}`,
      `Generar ${artifactLabel}`,
    ],
    "review-document": [
      "Review and apply safe corrections",
      "Revisar y aplicar correcciones seguras",
    ],
    "apply-corrections": [
      "Apply safe corrections",
      "Aplicar correcciones seguras",
    ],
    "review-human-finding": [
      "Review the human decision",
      "Revisar la decisión humana",
    ],
    "route-human-review": [
      "Route remaining findings to human review",
      "Pasar los hallazgos pendientes a revisión humana",
    ],
    "prepare-human-review": [
      "Continue to human review",
      "Continuar a revisión humana",
    ],
    "review-quality":
      action.target?.kind === "requirement"
        ? [
            `Review requirement ${action.target.id ?? ""}`,
            `Revisar requisito ${action.target.id ?? ""}`,
          ]
        : action.target?.kind === "section"
          ? [
              "Complete the required section",
              "Completar la sección obligatoria",
            ]
          : action.target?.kind === "finding"
            ? [
                `Review finding ${action.target.id ?? ""}`,
                `Revisar hallazgo ${action.target.id ?? ""}`,
              ]
            : [
                "Review approval requirements",
                "Revisar condiciones de aprobación",
              ],
    "review-approval": [
      `Review ${artifactLabel} for approval`,
      `Revisar ${artifactLabel} para aprobar`,
    ],
    "prepare-exports": [
      "Prepare approved export files",
      "Preparar archivos de la versión aprobada",
    ],
    "view-exports": ["View approved exports", "Ver exportaciones aprobadas"],
    "recover-discovery": [
      "Review the stopped discovery",
      "Revisar el descubrimiento detenido",
    ],
    "recover-draft": [
      "Review the stopped draft operation",
      "Revisar la operación de borrador detenida",
    ],
    "wait-for-operation": [
      "Wait for the current operation",
      "Esperar a que termine la operación",
    ],
  };
  return `${language === "es" ? "Siguiente paso" : "Next step"}: ${labels[action.id][language === "es" ? 1 : 0]}`;
}
