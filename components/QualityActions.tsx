"use client";

import type { CanonicalProject } from "@/lib/schemas";
import type {
  WorkspaceAction,
  WorkspaceState,
} from "@/lib/ux/workspace-schema";
import type {
  InterfaceLanguage,
  TraceabilityTarget,
} from "@/lib/ux/traceability";
import { qualityCriterionLabel } from "@/components/SourcesTraceability";
import { AgentTranslation } from "@/components/AgentTranslation";
import { deterministicReviewFindingInLanguage } from "@/lib/workflow/operation-narrative-language";
import "@/components/workspace-panels.css";

const local = (language: InterfaceLanguage, en: string, es: string) =>
  language === "es" ? es : en;

const actionCopy: Record<
  WorkspaceAction["code"],
  {
    title: [string, string];
    relevance: [string, string];
  }
> = {
  "add-source": {
    title: ["Add a readable source", "Agrega una fuente legible"],
    relevance: [
      "Discovery needs recorded source material to compare the request with the evidence.",
      "El descubrimiento necesita material registrado para contrastar la solicitud con la evidencia.",
    ],
  },
  "run-discovery": {
    title: [
      "Check the request against the sources",
      "Contrasta la solicitud con las fuentes",
    ],
    relevance: [
      "Targeted questions expose information gaps and stakeholder decisions before drafting.",
      "Las preguntas dirigidas identifican vacíos de información y decisiones pendientes antes de redactar.",
    ],
  },
  "resolve-conflict": {
    title: ["Resolve the conflicting input", "Resuelve la contradicción"],
    relevance: [
      "An accountable owner must reconcile conflicting evidence. A draft or a high score cannot settle the decision.",
      "La persona responsable debe conciliar la evidencia contradictoria. Un borrador o una puntuación alta no resuelven la decisión.",
    ],
  },
  "answer-question": {
    title: [
      "Answer the missing-information question",
      "Responde la pregunta pendiente",
    ],
    relevance: [
      "Record the accountable answer so the scope and assumptions remain explicit.",
      "Registra una respuesta responsable para que el alcance y los supuestos sean explícitos.",
    ],
  },
  "request-contribution": {
    title: [
      "Collect the stakeholder's input",
      "Recoge el aporte del participante",
    ],
    relevance: [
      "The relevant contributor should confirm their own decisions before the document relies on them.",
      "El participante correspondiente debe confirmar sus decisiones antes de incorporarlas al documento.",
    ],
  },
  "attach-evidence": {
    title: [
      "Review and attach exact source evidence",
      "Revisa y vincula evidencia exacta",
    ],
    relevance: [
      "An exact, valid citation makes the claim inspectable. Unsupported claims and inferences still need a human decision.",
      "Una cita exacta y válida permite inspeccionar la afirmación. Las afirmaciones sin respaldo y las inferencias requieren una decisión humana.",
    ],
  },
  "complete-section": {
    title: [
      "Complete the missing BRD content",
      "Completa el contenido pendiente del BRD",
    ],
    relevance: [
      "Required sections need meaningful content before the BRD can be signed off.",
      "Las secciones obligatorias deben tener contenido sustancial antes de aprobar el BRD.",
    ],
  },
  "improve-acceptance": {
    title: [
      "Make the acceptance criteria observable",
      "Haz verificables los criterios de aceptación",
    ],
    relevance: [
      "Describe the expected behavior and observable result so reviewers can verify the requirement.",
      "Describe el comportamiento esperado y un resultado observable para poder verificar el requisito.",
    ],
  },
  "resolve-finding": {
    title: ["Address the review finding", "Atiende el hallazgo de revisión"],
    relevance: [
      "Review the affected content and record the resolution, then reassess the changed version.",
      "Revisa el contenido afectado y registra la resolución; después vuelve a evaluar la versión modificada.",
    ],
  },
  "run-review": {
    title: [
      "Review the current document version",
      "Evalúa la versión actual del documento",
    ],
    relevance: [
      "Reassess after changes before claiming a quality improvement or requesting sign-off.",
      "Vuelve a evaluar los cambios antes de afirmar una mejora de calidad o solicitar la aprobación.",
    ],
  },
  "draft-document": {
    title: [
      "Generate the first BRD draft",
      "Genera el primer borrador del BRD",
    ],
    relevance: [
      "Use the saved sources and discovery decisions to create the first version for review.",
      "Usa las fuentes y decisiones guardadas para crear la primera versión que se revisará.",
    ],
  },
  "human-approval": {
    title: [
      "Request the named reviewer's sign-off",
      "Solicita la aprobación de la persona responsable",
    ],
    relevance: [
      "Quality checks support the decision; only an explicit human approval authorizes the approved document.",
      "Los controles de calidad apoyan la decisión; el documento requiere una aprobación humana explícita.",
    ],
  },
  "export-document": {
    title: ["Open the approved exports", "Abre las exportaciones aprobadas"],
    relevance: [
      "The export must match the approved document version and its existing export gate.",
      "La exportación debe coincidir con la versión aprobada y cumplir sus controles de exportación.",
    ],
  },
};

function affectedContent(
  project: CanonicalProject,
  action: WorkspaceAction,
): string | null {
  const target = action.target;
  if (!target.id) return null;
  switch (target.kind) {
    case "requirement": {
      const requirement = project.prd?.requirements.find(
        (entry) => entry.requirementId === target.id,
      );
      return requirement
        ? `${requirement.requirementId} / ${requirement.title}`
        : target.id;
    }
    case "section":
      return (
        project.prd?.sections.find((entry) => entry.sectionId === target.id)
          ?.title ?? target.id
      );
    case "source":
      return (
        project.sources.find((entry) => entry.documentId === target.id)
          ?.filename ?? target.id
      );
    case "question":
      return (
        project.clarificationQuestions.find(
          (entry) => entry.questionId === target.id,
        )?.question ?? target.id
      );
    case "stakeholder":
      return (
        project.stakeholderInputs.find(
          (entry) => entry.stakeholderId === target.id,
        )?.name ?? target.id
      );
    case "finding":
      return (
        project.reviewFindings.find((entry) => entry.findingId === target.id)
          ?.explanation ?? target.id
      );
    default:
      return null;
  }
}

function criterionDefinition(
  id: string,
  language: InterfaceLanguage,
): string | null {
  const definitions: Record<string, [string, string]> = {
    "required-section-completion": [
      "Non-empty required sections / required sections.",
      "Secciones obligatorias con contenido / secciones obligatorias.",
    ],
    "requirement-traceability": [
      "Requirements with at least one recorded citation / all requirements. Citation validity is checked separately.",
      "Requisitos con al menos una cita registrada / todos los requisitos. La validez de las citas se comprueba por separado.",
    ],
    "acceptance-criteria-coverage": [
      "Functional requirements with at least one acceptance criterion / functional requirements.",
      "Requisitos funcionales con al menos un criterio de aceptación / requisitos funcionales.",
    ],
    "requirement-testability": [
      "Requirements with a criterion of at least 40 characters and either Given/When context or recognized English or Spanish action wording / all requirements.",
      "Requisitos con un criterio de al menos 40 caracteres y contexto Given/When o términos de acción reconocidos en inglés o español / todos los requisitos.",
    ],
    "nfr-category-coverage": [
      "Represented categories / six categories: non-functional, security, privacy, operations, observability, accessibility.",
      "Categorías representadas / seis categorías: no funcionales, seguridad, privacidad, operación, observabilidad y accesibilidad.",
    ],
    "unsupported-requirements": [
      "Requirements other than inferred requirements without citations / all requirements.",
      "Requisitos distintos de los inferidos sin citas / todos los requisitos.",
    ],
    "unresolved-contradictions": [
      "Open contradiction findings are tracked separately from the composite.",
      "Los hallazgos de contradicción abiertos se controlan por separado del promedio.",
    ],
    "critical-findings": [
      "Open Critical findings must be resolved under the existing approval policy.",
      "Los hallazgos críticos abiertos deben resolverse según la política de aprobación existente.",
    ],
    "high-findings": [
      "Open High findings are shown for review separately from the composite.",
      "Los hallazgos altos abiertos se muestran para revisión por separado del promedio.",
    ],
    "human-approval-completion": [
      "Human-approved requirements / all requirements; excluded from the composite.",
      "Requisitos aprobados por una persona / todos los requisitos; se excluyen del promedio.",
    ],
    "domain-quality-guide-threshold": [
      "The minimum configured composite score for sign-off; not an additional score contribution.",
      "La puntuación mínima configurada para aprobar; no agrega puntos al indicador.",
    ],
  };
  return definitions[id]?.[language === "es" ? 1 : 0] ?? null;
}

export function QualityActions({
  canonicalProject,
  language,
  quality,
  onNavigate,
  onReassess,
  busy = false,
}: {
  canonicalProject: CanonicalProject;
  language: InterfaceLanguage;
  quality?: WorkspaceState["quality"];
  onNavigate?: (target: TraceabilityTarget) => void;
  onReassess?: () => void;
  busy?: boolean;
}) {
  const index = language === "es" ? 1 : 0;
  const status = quality?.status ?? "unassessed";
  const actions = quality?.actions.slice(0, 3) ?? [];
  const assessed = quality?.score !== null && quality?.score !== undefined;
  const blocking = quality?.blockingFindingIds ?? [];
  return (
    <section
      className="workspace-quality-actions"
      data-testid="workspace-quality-actions"
      aria-label={local(
        language,
        "Quality Guide Indicator and next improvements",
        "Indicador de la Guía de Calidad y próximas mejoras",
      )}
    >
      <div className="quality-actions__indicator">
        <h2>
          {local(
            language,
            "Quality Guide Indicator",
            "Indicador de la Guía de Calidad",
          )}
        </h2>
        <strong data-testid="workspace-quality-score">
          {assessed ? `${quality!.score}%` : "—"}
        </strong>
        <span data-testid="workspace-quality-status">
          {status === "reviewed"
            ? local(
                language,
                "Formal review recorded",
                "Revisión formal registrada",
              )
            : status === "provisional"
              ? local(language, "Provisional checks", "Controles provisionales")
              : local(language, "Not yet assessed", "Aún sin evaluar")}
        </span>
        {quality?.assessedVersion ? (
          <small>
            {local(language, "Assessed version", "Versión evaluada")} v
            {quality.assessedVersion}
          </small>
        ) : null}
        {onReassess && canonicalProject.prd ? (
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={onReassess}
            data-testid="workspace-reassess-quality"
          >
            {busy
              ? local(language, "Reviewing…", "Evaluando…")
              : local(
                  language,
                  "Reassess current version",
                  "Volver a evaluar la versión actual",
                )}
          </button>
        ) : null}
      </div>
      <div>
        <h2>
          {local(
            language,
            "What to improve next",
            "Qué mejorar a continuación",
          )}
        </h2>
        {actions.length ? (
          <ol className="quality-actions__list">
            {actions.map((action) => {
              const copy = actionCopy[action.code];
              const affected = affectedContent(canonicalProject, action);
              const finding =
                action.target.kind === "finding"
                  ? canonicalProject.reviewFindings.find(
                      (finding) => finding.findingId === action.target.id,
                    )
                  : null;
              const remediation = finding?.proposedRemediation;
              const deterministic =
                finding?.source === "Deterministic"
                  ? deterministicReviewFindingInLanguage(
                      finding,
                      language === "es" ? "Spanish" : "English",
                    )
                  : null;
              return (
                <li key={action.id} data-testid="workspace-quality-action">
                  <h3>{copy.title[index]}</h3>
                  {affected ? (
                    action.target.kind === "question" &&
                    action.target.id &&
                    canonicalProject.clarificationQuestions.some(
                      (entry) => entry.questionId === action.target.id,
                    ) ? (
                      <AgentTranslation
                        projectId={canonicalProject.metadata.projectId}
                        language={language}
                        locator={{
                          kind: "question",
                          id: action.target.id,
                          field: "question",
                        }}
                        original={affected}
                      />
                    ) : finding?.source === "Model review" ? (
                      <AgentTranslation
                        projectId={canonicalProject.metadata.projectId}
                        language={language}
                        locator={{
                          kind: "finding",
                          id: finding.findingId,
                          field: "explanation",
                        }}
                        original={finding.explanation}
                      />
                    ) : (
                      <p>{deterministic?.explanation ?? affected}</p>
                    )
                  ) : null}
                  {remediation ? (
                    <div>
                      <strong>
                        {local(
                          language,
                          "Recommended change",
                          "Cambio recomendado",
                        )}
                        :{" "}
                      </strong>
                      {finding?.source === "Model review" ? (
                        <AgentTranslation
                          projectId={canonicalProject.metadata.projectId}
                          language={language}
                          locator={{
                            kind: "finding",
                            id: finding.findingId,
                            field: "proposedRemediation",
                          }}
                          original={remediation}
                        />
                      ) : (
                        (deterministic?.proposedRemediation ?? remediation)
                      )}
                    </div>
                  ) : null}
                  <p>{copy.relevance[index]}</p>
                  {onNavigate ? (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => onNavigate(action.target)}
                    >
                      {local(
                        language,
                        "Open affected item and resolution flow",
                        "Abrir el elemento afectado y su resolución",
                      )}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="quality-actions__meta">
            {status === "unassessed"
              ? local(
                  language,
                  "Complete discovery and create a BRD to assess its quality.",
                  "Completa el descubrimiento y crea un BRD para evaluar su calidad.",
                )
              : local(
                  language,
                  "No additional improvement action is recorded. Check the approval requirements before requesting sign-off.",
                  "No hay más acciones de mejora registradas. Revisa los requisitos de aprobación antes de solicitarla.",
                )}
          </p>
        )}
      </div>
      <p className="quality-actions__note">
        {local(
          language,
          "Changes do not imply a better score. Reassess the current version before comparing results. Provisional ratings and formal review are separate; neither replaces human sign-off.",
          "Un cambio no implica una mejor puntuación. Vuelve a evaluar la versión actual antes de comparar resultados. Los controles provisionales y la revisión formal son distintos; ninguno sustituye la aprobación humana.",
        )}
      </p>
      <details
        className="quality-actions__explanation"
        data-testid="workspace-quality-explanation"
      >
        <summary>
          {local(
            language,
            "How the indicator and blockers work",
            "Cómo funcionan el indicador y los bloqueos",
          )}
        </summary>
        <p>
          {local(
            language,
            "The composite is the rounded mean of the applicable ratios below. Each included ratio has equal weight. A zero denominator is excluded from the composite. Contradiction counts, Critical/High findings, human approval, and the sign-off threshold are shown separately; they do not add score points.",
            "El indicador es el promedio redondeado de las proporciones aplicables que se muestran abajo. Cada proporción incluida tiene el mismo peso. Si el denominador es cero, se excluye del promedio. Las contradicciones, los hallazgos críticos y altos, la aprobación humana y el umbral de aprobación se muestran por separado; no agregan puntos.",
          )}
        </p>
        <p>
          {local(
            language,
            "Traceability counts requirements with recorded citations. Confirmed support excludes inferred requirements without citations. These ratios do not independently prove that a citation is valid: exact evidence, source validation, unresolved conflicts, and the approval policy remain separate checks. Section ratings use four equally weighted checks: content, valid evidence, acceptance criteria, and open findings.",
            "La trazabilidad cuenta los requisitos con citas registradas. El respaldo confirmado excluye los requisitos inferidos sin citas. Estas proporciones no demuestran por sí solas que una cita sea válida: la evidencia exacta, la validación de fuentes, los conflictos pendientes y la política de aprobación son controles separados. Las puntuaciones por sección usan cuatro controles con igual peso: contenido, evidencia válida, criterios de aceptación y hallazgos abiertos.",
          )}
        </p>
        {quality ? (
          <p>
            {local(
              language,
              "Minimum configured sign-off score",
              "Puntuación mínima configurada para aprobar",
            )}
            : {quality.threshold}%.{" "}
            {local(
              language,
              "Requirements with missing or invalid exact evidence",
              "Requisitos con evidencia exacta ausente o inválida",
            )}
            : {quality.missingEvidenceCount}.{" "}
            {local(language, "Blocking findings", "Hallazgos que bloquean")}:{" "}
            {blocking.length}.
          </p>
        ) : null}
        {quality?.criteria.length ? (
          <ul className="quality-actions__criteria">
            {quality.criteria.map((criterion) => (
              <li key={criterion.id}>
                <strong>
                  {qualityCriterionLabel(
                    criterion.id,
                    language,
                    criterion.label,
                  )}
                </strong>
                : {criterion.numerator}/{criterion.denominator}
                {criterionDefinition(criterion.id, language) ? (
                  <p>{criterionDefinition(criterion.id, language)}</p>
                ) : null}
                <small>
                  {criterion.included
                    ? `${local(language, "Weight", "Peso")}: ${criterion.weightPercent.toFixed(1)}% / ${local(language, "Contribution", "Contribución")}: ${criterion.contributionPercent.toFixed(1)} ${local(language, "points", "puntos")}`
                    : local(
                        language,
                        "Separate check; excluded from the composite",
                        "Control separado; excluido del promedio",
                      )}
                </small>
                {criterion.findingIds.length && onNavigate ? (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      onNavigate({
                        kind: "finding",
                        id: criterion.findingIds[0],
                      })
                    }
                  >
                    {local(
                      language,
                      "Inspect related findings",
                      "Inspeccionar hallazgos relacionados",
                    )}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            {local(
              language,
              "No score contributions have been recorded yet.",
              "Aún no hay contribuciones a la puntuación registradas.",
            )}
          </p>
        )}
        {blocking.length ? (
          <ul>
            {blocking.map((id) => (
              <li key={id}>
                {canonicalProject.reviewFindings.find(
                  (finding) => finding.findingId === id,
                )?.explanation ?? id}
                {onNavigate ? (
                  <p>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => onNavigate({ kind: "finding", id })}
                    >
                      {local(
                        language,
                        "Review blocking finding",
                        "Revisar hallazgo que bloquea",
                      )}
                    </button>
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </details>
    </section>
  );
}
