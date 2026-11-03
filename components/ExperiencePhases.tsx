"use client";

import {
  experiencePhase,
  phaseLabel,
  phaseStatusLabel,
  type ExperiencePhase,
} from "@/lib/ux/experience-phases";
import { tr, type UiLanguage } from "@/lib/ux/language";
import type { WorkspaceState } from "@/lib/ux/workspace-schema";

export function ExperiencePhases({
  state,
  hasDocument,
  selectedView,
  workspace,
  operation,
  language,
  onNavigate,
}: {
  state: string;
  hasDocument: boolean;
  selectedView: string;
  workspace: WorkspaceState | null;
  operation: string | null;
  language: UiLanguage;
  onNavigate: (phase: ExperiencePhase) => void;
}) {
  const phase = experiencePhase({
    state,
    hasDocument,
    selectedView,
    workspace,
    operation,
  });
  return (
    <section
      className="experience-phases"
      data-testid="experience-phases"
      aria-label={tr(
        language,
        "Workspace phases",
        "Fases del espacio de trabajo",
      )}
    >
      <div className="experience-phases__choices">
        {(["definition", "requirements"] as const).map((id, index) => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            data-current={phase.current === id}
            aria-current={phase.selected === id ? "location" : undefined}
          >
            <span className="experience-phases__number" aria-hidden="true">
              {index + 1}
            </span>
            <span>
              <strong>{phaseLabel(id, language)}</strong>
              <small>
                {phase.current === id
                  ? `${tr(language, "Current phase", "Fase actual")} / ${phaseStatusLabel(phase.status, language)}`
                  : id === "definition"
                    ? tr(
                        language,
                        "Request, sources and decisions",
                        "Solicitud, fuentes y decisiones",
                      )
                    : tr(
                        language,
                        "Draft, quality and human approval",
                        "Borrador, calidad y aprobación humana",
                      )}
              </small>
            </span>
            {phase.selected === id ? (
              <span className="experience-phases__selected">
                {tr(language, "Viewing", "En pantalla")}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <p>
        {tr(
          language,
          "These two workspace phases support the bank’s ideation and requirements evaluation. They do not replace its SDLC or add an approval process.",
          "Estas dos fases apoyan la ideación y la evaluación de requerimientos del banco. No sustituyen su ciclo de desarrollo ni añaden una aprobación.",
        )}
      </p>
    </section>
  );
}
