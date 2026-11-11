"use client";

import type { WorkspaceState, WorkspaceGap } from "@/lib/ux/workspace-schema";
import type { TraceabilityTarget } from "@/lib/ux/traceability";
import { tr, type UiLanguage } from "@/lib/ux/language";
import type { ReactNode } from "react";
import type { CanonicalProject } from "@/lib/schemas";
import { gapResponsibility } from "@/lib/ux/gap-responsibility";
import { interfaceText } from "@/lib/ux/interface-copy";
import { artifactLabel } from "@/lib/product-scope";
import "@/components/workflow-progress.css";

export function WorkflowProgress({
  workspace,
  selectedStage,
  language,
  onNavigate,
  onStage,
  action,
  busy = false,
  project,
}: {
  workspace: WorkspaceState;
  selectedStage: WorkspaceState["currentStage"];
  language: UiLanguage;
  onNavigate: (target: TraceabilityTarget) => void;
  onStage: (stage: WorkspaceState["currentStage"]) => void;
  action: ReactNode;
  busy?: boolean;
  project?: CanonicalProject;
}) {
  const labels = {
    discovery: tr(language, "Discovery", "Descubrimiento"),
    drafting: tr(language, "Drafting", "Redacción"),
    quality: tr(language, "Quality review", "Revisión de calidad"),
    approval: tr(language, "Human approval", "Aprobación humana"),
    export: tr(language, "Export", "Exportación"),
  };
  const statuses = {
    complete: tr(language, "Complete", "Completo"),
    current: tr(language, "In progress", "En curso"),
    upcoming: tr(language, "Upcoming", "Próximo"),
    blocked: tr(language, "Needs attention", "Requiere atención"),
  };
  const completed = workspace.progress.completedStages;
  const percent = workspace.progress.percent;
  const currentIndex = workspace.stages.findIndex(
    (stage) => stage.id === workspace.currentStage,
  );
  const failed = project?.workflowRuns.at(-1)?.state === "FAILED";
  const activeBlockers =
    workspace.currentStage === "discovery" ||
    workspace.currentStage === "drafting"
      ? workspace.draftPrerequisites
      : workspace.approvalBlockers;
  const blocker = activeBlockers[0];
  const stepLabel = tr(
    language,
    `Step ${currentIndex + 1} of 5 / ${labels[workspace.currentStage]}`,
    `Paso ${currentIndex + 1} de 5 / ${labels[workspace.currentStage]}`,
  );
  const gapLabel = (gap: WorkspaceGap) =>
    ({
      source: tr(
        language,
        "Add a readable source",
        "Añadir una fuente legible",
      ),
      readiness: tr(
        language,
        "Compare the request with sources",
        "Contrastar la solicitud con las fuentes",
      ),
      review: tr(
        language,
        "Reassess the current version",
        "Volver a evaluar la versión actual",
      ),
      approval: tr(
        language,
        "Review approval conditions",
        "Revisar condiciones de aprobación",
      ),
      question: gap.detail,
      stakeholder: gap.detail,
      conflict: gap.detail,
      section: gap.detail,
      evidence: gap.detail,
      acceptance: gap.detail,
      finding: gap.detail,
    })[gap.kind];
  return (
    <section
      className="workflow-progress-summary"
      data-testid="persisted-workflow-progress"
      data-current-stage={workspace.currentStage}
      aria-label={tr(
        language,
        "Saved workflow progress",
        "Progreso guardado del flujo",
      )}
    >
      <div className="workflow-progress-summary__top">
        <div className="workflow-progress-summary__meter">
          <strong data-testid="workflow-stage-label">{stepLabel}</strong>
          <progress
            max={5}
            value={completed}
            aria-label={tr(
              language,
              "Completed workflow stages",
              "Etapas del flujo completadas",
            )}
            aria-valuetext={tr(
              language,
              `${completed} of 5 stages completed`,
              `${completed} de 5 etapas completadas`,
            )}
          />
          <span className="workflow-progress-summary__completed">
            {tr(
              language,
              `${completed} of 5 completed`,
              `${completed} de 5 completados`,
            )}{" "}
            / {percent}%
          </span>
        </div>
        {action}
      </div>
      {busy ? (
        <p className="workflow-progress-summary__status" role="status">
          <span className="spinner" aria-hidden="true" />
          {tr(
            language,
            "Operation in progress. Completed stages remain unchanged until its result is saved.",
            "Operación en curso. Las etapas completadas no cambian hasta guardar el resultado.",
          )}
        </p>
      ) : failed ? (
        <p className="workflow-progress-summary__status" role="status">
          {tr(
            language,
            "The operation stopped. Your saved work is preserved.",
            "La operación se detuvo. Tu trabajo guardado se conserva.",
          )}
          <button
            type="button"
            className="button button--quiet"
            onClick={() => onStage(workspace.currentStage)}
          >
            {tr(language, "Review and continue", "Revisar y continuar")}
          </button>
        </p>
      ) : blocker ? (
        <p className="workflow-progress-summary__status">
          {tr(
            language,
            `${activeBlockers.length} pending ${activeBlockers.length === 1 ? "item" : "items"} before ${workspace.currentStage === "discovery" || workspace.currentStage === "drafting" ? "drafting" : "approval"}.`,
            `${activeBlockers.length} ${activeBlockers.length === 1 ? "pendiente" : "pendientes"} antes de ${workspace.currentStage === "discovery" || workspace.currentStage === "drafting" ? "redactar" : "aprobar"}.`,
          )}
          <button
            type="button"
            className="button button--quiet"
            onClick={() => onNavigate(blocker.target)}
          >
            {tr(language, "Resolve pending item", "Resolver pendiente")}
          </button>
        </p>
      ) : null}
      <details data-testid="workflow-gaps">
        <summary>
          {tr(
            language,
            "Stages, completeness and pending items",
            "Etapas, completitud y pendientes",
          )}{" "}
          / {workspace.gaps.length}
        </summary>
        <ol aria-label={tr(language, "Main stages", "Etapas principales")}>
          {workspace.stages.map((stage, index) => (
            <li key={stage.id}>
              <button
                type="button"
                onClick={() => onStage(stage.id)}
                aria-current={selectedStage === stage.id ? "page" : undefined}
                data-testid={`workspace-stage-${stage.id}`}
                data-status={stage.status}
              >
                <span aria-hidden="true">
                  {stage.status === "complete" ? "✓" : index + 1}
                </span>
                <span>
                  {labels[stage.id]}
                  <small>{statuses[stage.status]}</small>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="workflow-progress-summary__counts">
          <span>
            {tr(
              language,
              "Required BRD sections",
              "Secciones obligatorias del BRD",
            ).replaceAll("BRD", artifactLabel)}
            :{" "}
            <strong>
              {workspace.documentCompleteness.completed}/
              {workspace.documentCompleteness.total}
            </strong>
          </span>
          <span>
            {tr(
              language,
              "Requirements with exact evidence and observable criteria",
              "Requisitos con evidencia exacta y criterios verificables",
            )}
            :{" "}
            <strong>
              {workspace.requirementCompleteness.completed}/
              {workspace.requirementCompleteness.total}
            </strong>
          </span>
        </div>
        <p>
          {tr(
            language,
            "Drafting prerequisites, approval blockers, and contributor guidance are separate. Navigation and progress never resolve questions or approve documents.",
            "Los requisitos para redactar, los bloqueos de aprobación y las aportaciones pendientes se muestran por separado. La navegación y el progreso nunca resuelven preguntas ni aprueban documentos.",
          )}
        </p>
        <dl>
          <div>
            <dt>{tr(language, "Before drafting", "Antes de redactar")}</dt>
            <dd>{workspace.draftPrerequisites.length}</dd>
          </div>
          <div>
            <dt>{tr(language, "Before approval", "Antes de aprobar")}</dt>
            <dd>{workspace.approvalBlockers.length}</dd>
          </div>
          <div>
            <dt>{tr(language, "Final exports", "Exportaciones finales")}</dt>
            <dd>
              {workspace.exportDecision.allowed
                ? tr(
                    language,
                    "Approved version ready",
                    "Versión aprobada lista",
                  )
                : tr(
                    language,
                    "Locked until the exact version is approved",
                    "Bloqueadas hasta aprobar la versión exacta",
                  )}
            </dd>
          </div>
        </dl>
        {workspace.gaps.length ? (
          <ul>
            {workspace.gaps.map((gap) => {
              const owner = project ? gapResponsibility(project, gap) : null;
              return (
                <li key={`${gap.kind}-${gap.id}`}>
                  <button
                    type="button"
                    className="button button--quiet"
                    onClick={() => onNavigate(gap.target)}
                  >
                    {gapLabel(gap)}
                  </button>
                  <small>
                    {gap.blocks === "draft"
                      ? tr(
                          language,
                          "Drafting prerequisite",
                          "Requisito para redactar",
                        )
                      : gap.blocks === "approval"
                        ? tr(
                            language,
                            "Approval blocker",
                            "Bloqueo de aprobación",
                          )
                        : gap.blocks === "export"
                          ? tr(
                              language,
                              "Export blocker",
                              "Bloqueo de exportación",
                            )
                          : tr(
                              language,
                              "Follow-up guidance",
                              "Seguimiento recomendado",
                            )}
                  </small>
                  {owner?.role ? (
                    <small>
                      {tr(language, "Requested from", "Se solicita a")}:{" "}
                      {owner.name ? `${owner.name} / ` : ""}
                      {interfaceText(language, owner.role)}
                      {owner.participantId ? (
                        <>
                          {" "}
                          /{" "}
                          <button
                            type="button"
                            className="button button--quiet"
                            onClick={() =>
                              onNavigate({
                                kind: "stakeholder",
                                id: owner.participantId!,
                              })
                            }
                          >
                            {tr(
                              language,
                              "View recorded contribution",
                              "Ver aportación registrada",
                            )}
                          </button>
                        </>
                      ) : null}
                    </small>
                  ) : null}
                  {owner?.references.map((reference) => (
                    <button
                      type="button"
                      className="button button--quiet"
                      key={`${reference.documentId}-${reference.chunkId}-${reference.shortEvidenceSnippet}`}
                      onClick={() =>
                        onNavigate({
                          kind: "source",
                          id: reference.documentId,
                          chunkId: reference.chunkId,
                        })
                      }
                    >
                      {tr(language, "Source", "Fuente")}:{" "}
                      {project?.sources.find(
                        (source) => source.documentId === reference.documentId,
                      )?.filename ?? reference.documentId}{" "}
                      / {reference.sectionHeading ?? reference.chunkId}
                    </button>
                  ))}
                </li>
              );
            })}
          </ul>
        ) : (
          <p>
            {tr(
              language,
              "No recorded gaps for this version.",
              "No hay vacíos registrados para esta versión.",
            )}
          </p>
        )}
      </details>
    </section>
  );
}
