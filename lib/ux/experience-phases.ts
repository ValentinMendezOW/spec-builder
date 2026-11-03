import type { WorkspaceState } from "@/lib/ux/workspace-schema";
import { tr, type UiLanguage } from "@/lib/ux/language";

export type ExperiencePhase = "definition" | "requirements";

export function phaseLabel(phase: ExperiencePhase, language: UiLanguage) {
  return phase === "definition"
    ? tr(language, "Ideation & definition", "Ideación y definición")
    : tr(
        language,
        "Requirements generation & review",
        "Generación y revisión de requerimientos",
      );
}

/** Presentation only: no transition, approval, or evidence is inferred from navigation. */
export function experiencePhase(input: {
  state: string;
  hasDocument: boolean;
  selectedView: string;
  workspace?: WorkspaceState | null;
  operation?: string | null;
}) {
  const generating =
    input.operation === "GENERATE_PRD" || input.state === "GENERATING";
  const reviewing =
    ["RUN_REVIEW", "APPLY_REVISION"].includes(input.operation ?? "") ||
    [
      "DETERMINISTIC_VALIDATION",
      "MODEL_REVIEW",
      "REVISING",
      "FINAL_VALIDATION",
    ].includes(input.state);
  const current: ExperiencePhase =
    input.hasDocument || generating || reviewing
      ? "requirements"
      : "definition";
  const selected: ExperiencePhase | null = [
    "project-setup",
    "sources",
    "readiness",
    "traceability",
  ].includes(input.selectedView)
    ? "definition"
    : ["prd-workspace", "quality-review", "exports", "jira-backlog"].includes(
          input.selectedView,
        )
      ? "requirements"
      : input.selectedView === "dashboard"
        ? current
        : null;
  const status = generating
    ? "generating"
    : reviewing
      ? "reviewing"
      : input.state === "FAILED"
        ? "failed"
        : input.state === "BLOCKED"
          ? "blocked"
          : input.workspace?.exportDecision.allowed
            ? "approved"
            : input.hasDocument
              ? "draft"
              : input.state === "READY_TO_GENERATE"
                ? "ready"
                : "defining";
  return { current, selected, status } as const;
}

export function phaseStatusLabel(
  status: ReturnType<typeof experiencePhase>["status"],
  language: UiLanguage,
) {
  const labels = {
    defining: ["Define the request", "Define la solicitud"],
    ready: ["Ready to draft", "Preparado para redactar"],
    generating: ["Generating the draft", "Generando el borrador"],
    reviewing: ["Reviewing the draft", "Revisando el borrador"],
    failed: [
      "Run failed / saved work preserved",
      "Ejecución fallida / trabajo guardado conservado",
    ],
    blocked: ["Pending decisions", "Decisiones pendientes"],
    draft: ["Draft awaiting review", "Borrador pendiente de revisión"],
    approved: ["Current version approved", "Versión actual aprobada"],
  } as const;
  return tr(language, labels[status][0], labels[status][1]);
}
