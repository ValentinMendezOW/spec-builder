"use client";

import { useMemo, useState } from "react";
import { AgentTranslation } from "@/components/AgentTranslation";
import { DecisionsTimeline } from "@/components/DecisionsTimeline";
import { deterministicReviewFindingInLanguage } from "@/lib/workflow/operation-narrative-language";

import type {
  CanonicalProject,
  SourceDocument,
  SourceReference,
} from "@/lib/schemas";
import {
  inspectEvidence,
  inspectableAudit,
  linkedEvidenceItems,
  requirementQualityCriteria,
  sourceGroup,
  traceabilityContext,
  type EvidenceIssue,
  type InterfaceLanguage,
  type SourceGroup,
  type TraceabilityContext,
  type TraceabilityTarget,
} from "@/lib/ux/traceability";
import "@/components/workspace-panels.css";

const local = (language: InterfaceLanguage, en: string, es: string) =>
  language === "es" ? es : en;

const metricLabels: Record<string, [string, string]> = {
  "required-section-completion": [
    "Required sections",
    "Secciones obligatorias",
  ],
  "requirement-traceability": [
    "Requirement traceability",
    "Trazabilidad de requisitos",
  ],
  "acceptance-criteria-coverage": [
    "Acceptance criteria",
    "Criterios de aceptación",
  ],
  "requirement-testability": [
    "Testable requirements",
    "Requisitos verificables",
  ],
  "nfr-category-coverage": [
    "Non-functional coverage",
    "Cobertura no funcional",
  ],
  "unresolved-contradictions": [
    "Unresolved contradictions",
    "Contradicciones pendientes",
  ],
  "unsupported-requirements": [
    "Confirmed source support",
    "Respaldo confirmado en fuentes",
  ],
  "critical-findings": ["Critical findings", "Hallazgos críticos"],
  "high-findings": ["High findings", "Hallazgos de prioridad alta"],
  "human-approval-completion": ["Human review", "Revisión humana"],
  "domain-quality-guide-threshold": [
    "Quality Guide threshold",
    "Umbral de la Guía de Calidad",
  ],
  "jira-readiness": ["Delivery readiness", "Preparación para la entrega"],
};
export function qualityCriterionLabel(
  id: string,
  language: InterfaceLanguage,
  fallback = id,
): string {
  const label = metricLabels[id];
  return label ? label[language === "es" ? 1 : 0] : fallback;
}

function sourceTypeLabel(source: SourceDocument, language: InterfaceLanguage) {
  if (language === "en") return source.sourceType;
  const labels: Record<SourceDocument["sourceType"], string> = {
    "Business input": "Información de negocio",
    Policy: "Política",
    "Regulatory guidance": "Guía regulatoria",
    "Architecture standard": "Estándar de arquitectura",
    "Source code": "Código fuente",
    "Security standard": "Estándar de seguridad",
    "Data standard": "Estándar de datos",
    "Historical example": "Ejemplo histórico",
    "Existing Jira item": "Elemento de Jira existente",
    "Workshop note": "Nota de taller",
    Other: "Otro",
  };
  return labels[source.sourceType];
}

function authorityLabel(source: SourceDocument, language: InterfaceLanguage) {
  if (language === "en") return source.authority;
  return {
    Authoritative: "Fuente de autoridad",
    Supporting: "Fuente de apoyo",
    "Historical example only": "Solo ejemplo histórico",
    Unverified: "Sin verificar",
  }[source.authority];
}

function roleLabel(
  role: CanonicalProject["stakeholderInputs"][number]["targetRole"],
  language: InterfaceLanguage,
) {
  void language;
  return role;
}

function evidenceIssueLabel(issue: EvidenceIssue, language: InterfaceLanguage) {
  const labels: Record<EvidenceIssue, [string, string]> = {
    "snapshot-unavailable": [
      "The source snapshot for this version is unavailable.",
      "No está disponible la copia de las fuentes de esta versión.",
    ],
    "unknown-document": [
      "The referenced source is missing from this version.",
      "La fuente citada no está en esta versión.",
    ],
    "unknown-chunk": [
      "The referenced passage is missing from this source.",
      "El pasaje citado no está en esta fuente.",
    ],
    "excluded-document": [
      "This source is excluded from the working evidence.",
      "Esta fuente está excluida de la evidencia de trabajo.",
    ],
    "source-unreadable": [
      "This source has no completed text extraction.",
      "Esta fuente no tiene una extracción de texto completa.",
    ],
    "wrong-document": [
      "The passage belongs to a different source.",
      "El pasaje pertenece a otra fuente.",
    ],
    "wrong-page": [
      "The cited page does not match the recorded passage.",
      "La página citada no coincide con el pasaje registrado.",
    ],
    "wrong-authority": [
      "The cited authority does not match the recorded source.",
      "La autoridad citada no coincide con la fuente registrada.",
    ],
    "quote-not-present": [
      "The exact quoted text is not present in the recorded passage.",
      "El texto citado no aparece literalmente en el pasaje registrado.",
    ],
    "heading-mismatch": [
      "The cited heading does not match the recorded passage.",
      "El encabezado citado no coincide con el pasaje registrado.",
    ],
  };
  return labels[issue][language === "es" ? 1 : 0];
}

const itemId = (kind: string, id: string) => `trace-${kind}-${id}`;
const passageId = (documentId: string, chunkId: string) =>
  `${documentId.length}-${documentId}-${chunkId}`;
function reveal(kind: string, id: string) {
  const element = document.getElementById(itemId(kind, id));
  if (!element) return;
  let parent: HTMLElement | null = element;
  while (parent) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
    parent = parent.parentElement;
  }
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  const target = element.matches("details")
    ? element.querySelector<HTMLElement>("summary")
    : element;
  target?.focus({ preventScroll: true });
}

function EvidenceReference({
  reference,
  context,
  language,
  onReveal,
}: {
  reference: SourceReference;
  context: TraceabilityContext;
  language: InterfaceLanguage;
  onReveal: (reference: SourceReference) => void;
}) {
  const result = inspectEvidence(context, reference);
  const source = context.sources.find(
    (entry) => entry.documentId === reference.documentId,
  );
  return (
    <div
      className={`trace-evidence ${result.valid ? "trace-evidence--valid" : "trace-evidence--attention"}`}
    >
      <p className="trace-status">
        <span aria-hidden="true">{result.valid ? "✓" : "!"}</span>{" "}
        {result.valid
          ? local(
              language,
              "Verified literal excerpt",
              "Extracto literal verificado",
            )
          : local(
              language,
              "Evidence needs review",
              "La evidencia requiere revisión",
            )}
      </p>
      <blockquote>{reference.shortEvidenceSnippet}</blockquote>
      <p className="trace-meta">
        {source?.filename ?? reference.documentId} / {reference.chunkId}
        {reference.pageNumber !== null
          ? ` / ${local(language, "page", "página")} ${reference.pageNumber}`
          : ""}
      </p>
      {result.issues.length ? (
        <ul className="trace-issues">
          {result.issues.map((issue) => (
            <li key={issue}>{evidenceIssueLabel(issue, language)}</li>
          ))}
        </ul>
      ) : null}
      {source?.chunks.some((chunk) => chunk.chunkId === reference.chunkId) ? (
        <button
          type="button"
          className="text-button"
          onClick={() => onReveal(reference)}
        >
          {local(
            language,
            "Read the exact source passage",
            "Leer el pasaje exacto de la fuente",
          )}
        </button>
      ) : null}
    </div>
  );
}

function SourceEntry({
  projectId,
  source,
  context,
  language,
  onNavigate,
  highlightedEvidence,
}: {
  projectId: string;
  source: SourceDocument;
  context: TraceabilityContext;
  language: InterfaceLanguage;
  onNavigate?: (target: TraceabilityTarget) => void;
  highlightedEvidence?: SourceReference;
}) {
  const linked = linkedEvidenceItems(context, source.documentId);
  return (
    <details className="trace-source" id={itemId("source", source.documentId)}>
      <summary>
        <span>
          <strong>{source.filename}</strong>
          <small>
            {sourceTypeLabel(source, language)} /{" "}
            {authorityLabel(source, language)}
          </small>
        </span>
        <span>
          {source.chunks.length} {local(language, "passages", "pasajes")}
        </span>
      </summary>
      <div className="trace-source__body">
        <p className="trace-meta">
          {source.documentId} / {local(language, "Recorded", "Registrado")}{" "}
          {new Date(source.createdAt).toLocaleString(language)}
        </p>
        <p>
          {source.included
            ? local(
                language,
                "Included in this source context",
                "Incluida en este contexto de fuentes",
              )
            : local(
                language,
                "Excluded from this source context",
                "Excluida de este contexto de fuentes",
              )}
          {source.extractionStatus !== "Extracted"
            ? ` / ${local(language, "Text extraction is incomplete", "La extracción de texto está incompleta")}`
            : ""}
        </p>
        {source.warnings.length ? (
          <ul>
            {source.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        ) : null}
        <p className="trace-meta">
          {local(
            language,
            "Recorded content hash",
            "Huella de contenido registrada",
          )}
          : <code>{source.checksum}</code>
        </p>
        <p>
          {linked.requirements.length}{" "}
          {local(language, "linked requirements", "requisitos vinculados")} /{" "}
          {linked.sections.length}{" "}
          {local(language, "linked sections", "secciones vinculadas")}
        </p>
        {!source.chunks.length ? (
          <p>
            {local(
              language,
              "No extracted passages are available. Add readable text in source management.",
              "No hay pasajes extraídos disponibles. Agrega texto legible en la gestión de fuentes.",
            )}
          </p>
        ) : null}
        {source.chunks.map((chunk) => {
          const items = linkedEvidenceItems(
            context,
            source.documentId,
            chunk.chunkId,
          );
          const quote =
            highlightedEvidence?.documentId === source.documentId &&
            highlightedEvidence.chunkId === chunk.chunkId
              ? highlightedEvidence.shortEvidenceSnippet
              : null;
          const quoteStart = quote ? chunk.text.indexOf(quote) : -1;
          return (
            <details
              key={chunk.chunkId}
              className="trace-passage"
              id={itemId("chunk", passageId(source.documentId, chunk.chunkId))}
            >
              <summary>
                {chunk.sectionHeading ?? chunk.chunkId}
                {chunk.pageNumber !== null
                  ? ` / ${local(language, "page", "página")} ${chunk.pageNumber}`
                  : ""}
              </summary>
              <p className="trace-meta">
                {chunk.chunkId} /{" "}
                {local(
                  language,
                  "Recorded passage hash",
                  "Huella del pasaje registrada",
                )}
                : <code>{chunk.checksum}</code>
              </p>
              {quote && quoteStart >= 0 ? (
                <p className="trace-status">
                  {local(
                    language,
                    "Selected citation is marked in the passage below.",
                    "La cita seleccionada está marcada en el pasaje de abajo.",
                  )}
                </p>
              ) : null}
              <blockquote className="trace-passage__text">
                {quote && quoteStart >= 0 ? (
                  <>
                    {chunk.text.slice(0, quoteStart)}
                    <mark>{quote}</mark>
                    {chunk.text.slice(quoteStart + quote.length)}
                  </>
                ) : (
                  chunk.text
                )}
              </blockquote>
              {items.requirements.length ||
              items.sections.length ||
              items.questions.length ? (
                <div
                  className="trace-links"
                  aria-label={local(
                    language,
                    "Items citing this passage",
                    "Elementos que citan este pasaje",
                  )}
                >
                  {items.requirements.map((entry) => (
                    <button
                      key={entry.requirementId}
                      type="button"
                      className="text-button"
                      onClick={() => reveal("requirement", entry.requirementId)}
                    >
                      {entry.requirementId} / {entry.title}
                    </button>
                  ))}
                  {items.sections.map((entry) => (
                    <button
                      key={entry.sectionId}
                      type="button"
                      className="text-button"
                      onClick={() => reveal("section", entry.sectionId)}
                    >
                      {entry.title}
                    </button>
                  ))}
                  {items.questions.map((entry) => (
                    <div key={entry.questionId}>
                      {context.sourceSnapshot === "current" ? (
                        <AgentTranslation
                          projectId={projectId}
                          language={language}
                          locator={{
                            kind: "question",
                            id: entry.questionId,
                            field: "question",
                          }}
                          original={entry.question}
                        />
                      ) : (
                        <p>{entry.question}</p>
                      )}
                      {context.sourceSnapshot === "current" && onNavigate ? (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() =>
                            onNavigate({
                              kind: "question",
                              id: entry.questionId,
                            })
                          }
                        >
                          {local(
                            language,
                            "Open discovery question",
                            "Abrir pregunta de descubrimiento",
                          )}
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p>
                  {local(
                    language,
                    "No BRD claim or discovery question cites this passage in the selected context.",
                    "Ninguna afirmación del BRD ni pregunta de descubrimiento cita este pasaje en el contexto seleccionado.",
                  )}
                </p>
              )}
            </details>
          );
        })}
      </div>
    </details>
  );
}

export function SourcesTraceability({
  canonicalProject,
  language,
  onNavigate,
  initialDecisionVersionId,
}: {
  canonicalProject: CanonicalProject;
  language: InterfaceLanguage;
  onNavigate?: (target: TraceabilityTarget) => void;
  initialDecisionVersionId?: string;
}) {
  const [selectedVersionId, setSelectedVersionId] = useState("current");
  const [auditLimit, setAuditLimit] = useState(15);
  const [highlight, setHighlight] = useState<{
    versionId: string;
    reference: SourceReference;
  } | null>(null);
  function revealEvidence(reference: SourceReference) {
    setHighlight({ versionId: selectedVersionId, reference });
    reveal("chunk", passageId(reference.documentId, reference.chunkId));
  }
  const context = useMemo(
    () => traceabilityContext(canonicalProject, selectedVersionId),
    [canonicalProject, selectedVersionId],
  );
  const audit = useMemo(
    () => inspectableAudit(canonicalProject),
    [canonicalProject],
  );
  const groups: { id: SourceGroup; title: string; description: string }[] = [
    {
      id: "reference",
      title: local(language, "Reference materials", "Materiales de referencia"),
      description: local(
        language,
        "Policies, standards, regulatory guidance, and historical examples.",
        "Políticas, estándares, guías regulatorias y ejemplos históricos.",
      ),
    },
    {
      id: "sme",
      title: local(
        language,
        "SME and business inputs",
        "Aportes de especialistas y del negocio",
      ),
      description: local(
        language,
        "Business inputs, workshop notes, and recorded stakeholder contributions.",
        "Información de negocio, notas de talleres y contribuciones registradas de los participantes.",
      ),
    },
    {
      id: "supporting",
      title: local(language, "Supporting sources", "Fuentes de apoyo"),
      description: local(
        language,
        "Other source materials, existing work items, and source code.",
        "Otros materiales, elementos de trabajo existentes y código fuente.",
      ),
    },
  ];
  const unsupported =
    context.document?.requirements.filter(
      (entry) =>
        entry.inference ||
        !entry.sourceReferences.length ||
        entry.sourceReferences.some(
          (reference) => !inspectEvidence(context, reference).valid,
        ),
    ) ?? [];
  const conflicts = context.findings.filter(
    (entry) =>
      entry.status === "Open" && /contradiction|conflict/i.test(entry.category),
  );
  const openBlockers = context.blockers.filter(
    (entry) => entry.status === "Open",
  );
  const requirements = context.document?.requirements ?? [];
  const sections = context.document?.sections ?? [];

  return (
    <section
      className="screen traceability-workspace"
      data-testid="sources-traceability"
      aria-labelledby="traceability-title"
    >
      <header className="traceability-header">
        <div>
          <h2 id="traceability-title">
            {local(
              language,
              "Sources & Traceability",
              "Fuentes y trazabilidad",
            )}
          </h2>
          <p>
            {local(
              language,
              "Follow the evidence from a source passage to the BRD and its Quality Guide checks.",
              "Sigue la evidencia desde un pasaje de la fuente hasta el BRD y los controles de la Guía de Calidad.",
            )}
          </p>
        </div>
        <label>
          {local(language, "Evidence context", "Contexto de evidencia")}
          <select
            value={selectedVersionId}
            onChange={(event) => setSelectedVersionId(event.target.value)}
            data-testid="traceability-version"
          >
            <option value="current">
              {local(
                language,
                "Current workspace",
                "Espacio de trabajo actual",
              )}
              {canonicalProject.prd
                ? ` / v${canonicalProject.prd.version}`
                : ""}
            </option>
            {canonicalProject.prdVersions.map((version) => (
              <option key={version.versionId} value={version.versionId}>
                v{version.version} /{" "}
                {local(language, "saved snapshot", "copia guardada")}
              </option>
            ))}
          </select>
        </label>
      </header>
      <p
        className={`trace-context ${context.sourceSnapshot === "unavailable" ? "trace-context--warning" : ""}`}
        data-testid="traceability-context"
      >
        {context.sourceSnapshot === "archived"
          ? local(
              language,
              "Historical view: excerpts are checked only against the archived sources for this version. Changes here cannot edit the saved BRD.",
              "Vista histórica: los extractos se validan únicamente contra las fuentes archivadas para esta versión. Esta vista no modifica el BRD guardado.",
            )
          : context.sourceSnapshot === "unavailable"
            ? local(
                language,
                "Historical source snapshot unavailable. Saved citations remain inspectable, but their evidence cannot be verified against today's sources.",
                "La copia histórica de las fuentes no está disponible. Puedes inspeccionar las citas guardadas, pero no se pueden verificar contra las fuentes actuales.",
              )
            : local(
                language,
                "Current evidence is checked against the current saved sources. An excerpt match confirms its provenance; it does not prove the claim or grant approval.",
                "La evidencia actual se valida contra las fuentes guardadas actuales. La coincidencia de un extracto confirma su procedencia; no demuestra la afirmación ni otorga aprobación.",
              )}
      </p>
      <nav
        className="trace-jump-links"
        aria-label={local(
          language,
          "Traceability navigation",
          "Navegación de trazabilidad",
        )}
      >
        <button type="button" onClick={() => reveal("group", "sources")}>
          {local(language, "Sources", "Fuentes")}
        </button>
        <button type="button" onClick={() => reveal("group", "requirements")}>
          {local(language, "Requirements", "Requisitos")} ({requirements.length}
          )
        </button>
        <button type="button" onClick={() => reveal("group", "sections")}>
          {local(language, "BRD sections", "Secciones del BRD")} (
          {sections.length})
        </button>
        <button type="button" onClick={() => reveal("group", "quality")}>
          {local(language, "Quality Guide", "Guía de Calidad")}
        </button>
        <button type="button" onClick={() => reveal("group", "decisions")}>
          {local(language, "Decisions", "Decisiones")}
        </button>
        <button type="button" onClick={() => reveal("group", "audit")}>
          {local(language, "Audit trail", "Registro de auditoría")}
        </button>
      </nav>

      {unsupported.length ||
      conflicts.length ||
      openBlockers.length ||
      context.contradictions.length ||
      context.unsupportedAssumptions.length ? (
        <section
          className="trace-attention"
          aria-label={local(
            language,
            "Evidence gaps and conflicts",
            "Vacíos de evidencia y conflictos",
          )}
        >
          <h3>
            {local(
              language,
              "Evidence needing attention",
              "Evidencia que requiere atención",
            )}
          </h3>
          <p>
            {unsupported.length}{" "}
            {local(
              language,
              "requirements are inferred, unsupported, or have an unverified citation",
              "requisitos son inferidos, carecen de respaldo o tienen una cita sin verificar",
            )}{" "}
            / {conflicts.length}{" "}
            {local(language, "open conflicts", "conflictos abiertos")}
          </p>
          <div className="trace-links">
            {unsupported.slice(0, 3).map((entry) => (
              <button
                type="button"
                className="text-button"
                key={entry.requirementId}
                onClick={() => reveal("requirement", entry.requirementId)}
              >
                {entry.requirementId} / {entry.title}
              </button>
            ))}
            {conflicts.slice(0, 3).map((entry) => (
              <div key={entry.findingId}>
                {entry.source === "Model review" &&
                context.sourceSnapshot === "current" ? (
                  <AgentTranslation
                    projectId={canonicalProject.metadata.projectId}
                    language={language}
                    locator={{
                      kind: "finding",
                      id: entry.findingId,
                      field: "explanation",
                    }}
                    original={entry.explanation}
                  />
                ) : (
                  <p>
                    {entry.source === "Deterministic"
                      ? deterministicReviewFindingInLanguage(
                          entry,
                          language === "es" ? "Spanish" : "English",
                        ).explanation
                      : entry.explanation}
                  </p>
                )}
                {context.sourceSnapshot === "current" && onNavigate ? (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      onNavigate({ kind: "finding", id: entry.findingId })
                    }
                  >
                    {local(language, "Review conflict", "Revisar conflicto")}
                  </button>
                ) : null}
              </div>
            ))}
            {openBlockers.map((entry) => (
              <div key={entry.blockerId}>
                <p>
                  <strong>
                    {local(
                      language,
                      "Open stakeholder decision",
                      "Decisión pendiente del participante",
                    )}
                  </strong>
                </p>
                {context.sourceSnapshot === "current" ? (
                  <AgentTranslation
                    projectId={canonicalProject.metadata.projectId}
                    language={language}
                    locator={{
                      kind: "blocker",
                      id: entry.blockerId,
                      field: "description",
                    }}
                    original={entry.description}
                  />
                ) : (
                  <p>{entry.description}</p>
                )}
                {entry.sourceReferences.map((reference, index) => (
                  <EvidenceReference
                    key={`${reference.chunkId}-${index}`}
                    reference={reference}
                    context={context}
                    language={language}
                    onReveal={revealEvidence}
                  />
                ))}
                {context.sourceSnapshot === "current" && onNavigate ? (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      onNavigate({ kind: "question", id: entry.questionId })
                    }
                  >
                    {local(
                      language,
                      "Open the decision question",
                      "Abrir la pregunta de decisión",
                    )}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          {context.contradictions.length ||
          context.unsupportedAssumptions.length ? (
            <details>
              <summary>
                {local(
                  language,
                  "Recorded discovery observations",
                  "Observaciones registradas en el descubrimiento",
                )}
              </summary>
              <p>
                {local(
                  language,
                  "These are observations from the saved analysis. Open decisions and findings above retain their own current status.",
                  "Estas observaciones provienen del análisis guardado. Las decisiones y los hallazgos anteriores conservan su propio estado actual.",
                )}
              </p>
              <ul>
                {context.contradictions.map((entry, index) => (
                  <li key={`conflict-${index}`}>
                    {context.sourceSnapshot === "current" &&
                    canonicalProject.readiness ? (
                      <AgentTranslation
                        projectId={canonicalProject.metadata.projectId}
                        language={language}
                        locator={{
                          kind: "readiness",
                          id: canonicalProject.readiness.analysisId,
                          field: "contradictions",
                          index,
                        }}
                        original={entry}
                      />
                    ) : (
                      entry
                    )}
                  </li>
                ))}
                {context.unsupportedAssumptions.map((entry, index) => (
                  <li key={`assumption-${index}`}>
                    {context.sourceSnapshot === "current" &&
                    canonicalProject.readiness ? (
                      <AgentTranslation
                        projectId={canonicalProject.metadata.projectId}
                        language={language}
                        locator={{
                          kind: "readiness",
                          id: canonicalProject.readiness.analysisId,
                          field: "unsupportedAssumptions",
                          index,
                        }}
                        original={entry}
                      />
                    ) : (
                      entry
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      ) : null}

      <section
        className="trace-source-groups"
        id={itemId("group", "sources")}
        tabIndex={-1}
      >
        {groups.map((group) => {
          const sources = context.sources.filter(
            (source) => sourceGroup(source) === group.id,
          );
          return (
            <section key={group.id} className="trace-source-group">
              <h3>
                {group.title} <small>({sources.length})</small>
              </h3>
              <p>{group.description}</p>
              {sources.map((source) => (
                <SourceEntry
                  projectId={canonicalProject.metadata.projectId}
                  key={source.documentId}
                  source={source}
                  context={context}
                  language={language}
                  onNavigate={onNavigate}
                  highlightedEvidence={
                    highlight?.versionId === selectedVersionId
                      ? highlight.reference
                      : undefined
                  }
                />
              ))}
              {group.id === "sme"
                ? context.stakeholderInputs.map((entry) => (
                    <details key={entry.stakeholderId} className="trace-source">
                      <summary>
                        {entry.name} / {roleLabel(entry.targetRole, language)}
                      </summary>
                      <div className="trace-source__body">
                        <p>
                          {local(
                            language,
                            "Latest recorded contribution",
                            "Última contribución registrada",
                          )}{" "}
                          / {new Date(entry.updatedAt).toLocaleString(language)}
                        </p>
                        <p>
                          {entry.inputStatus === "Contributed"
                            ? local(
                                language,
                                "Contributed",
                                "Contribución recibida",
                              )
                            : entry.inputStatus === "Not required"
                              ? local(
                                  language,
                                  "Input not required",
                                  "Aporte no requerido",
                                )
                              : local(
                                  language,
                                  "Awaiting input",
                                  "Aporte pendiente",
                                )}
                        </p>
                        <p>
                          {entry.response ||
                            local(
                              language,
                              "No response has been recorded.",
                              "No se ha registrado una respuesta.",
                            )}
                        </p>
                        <p className="trace-meta">
                          {local(
                            language,
                            "A contribution is not a source citation unless it has been captured and cited as source evidence.",
                            "Una contribución no es una cita hasta que se registra y se cita como evidencia de una fuente.",
                          )}
                        </p>
                        {context.sourceSnapshot === "current" && onNavigate ? (
                          <button
                            type="button"
                            className="text-button"
                            onClick={() =>
                              onNavigate({
                                kind: "stakeholder",
                                id: entry.stakeholderId,
                              })
                            }
                          >
                            {local(
                              language,
                              "Open stakeholder questions",
                              "Abrir preguntas del participante",
                            )}
                          </button>
                        ) : null}
                      </div>
                    </details>
                  ))
                : null}
              {!sources.length &&
              (group.id !== "sme" || !context.stakeholderInputs.length) ? (
                <p className="trace-empty">
                  {context.sourceSnapshot === "unavailable"
                    ? local(
                        language,
                        "Source history is unavailable for this version.",
                        "El historial de fuentes no está disponible para esta versión.",
                      )
                    : local(
                        language,
                        "No saved materials in this group.",
                        "No hay materiales guardados en este grupo.",
                      )}
                </p>
              ) : null}
            </section>
          );
        })}
      </section>

      <details
        className="trace-connections"
        id={itemId("group", "requirements")}
      >
        <summary>
          {local(
            language,
            "Requirements and their evidence",
            "Requisitos y su evidencia",
          )}{" "}
          / {requirements.length}
        </summary>
        {!requirements.length ? (
          <p>
            {local(
              language,
              "Generate a BRD to inspect requirement connections.",
              "Genera un BRD para inspeccionar las conexiones de los requisitos.",
            )}
          </p>
        ) : null}
        {requirements.map((requirement) => (
          <details
            key={requirement.requirementId}
            className="trace-claim"
            id={itemId("requirement", requirement.requirementId)}
          >
            <summary>
              {requirement.requirementId} / {requirement.title}
            </summary>
            <p>{requirement.requirementStatement}</p>
            {requirement.inference ? (
              <p className="trace-status">
                !{" "}
                {local(
                  language,
                  "Inferred requirement: needs an accountable human decision.",
                  "Requisito inferido: requiere una decisión humana responsable.",
                )}
              </p>
            ) : null}
            {!requirement.sourceReferences.length ? (
              <p className="trace-status">
                !{" "}
                {local(
                  language,
                  "Unsupported: no source citation is recorded.",
                  "Sin respaldo: no hay ninguna cita de fuente registrada.",
                )}
              </p>
            ) : (
              requirement.sourceReferences.map((reference, index) => (
                <EvidenceReference
                  key={`${reference.chunkId}-${index}`}
                  reference={reference}
                  context={context}
                  language={language}
                  onReveal={revealEvidence}
                />
              ))
            )}
            <div className="trace-links">
              {sections
                .filter((entry) =>
                  entry.requirementIds.includes(requirement.requirementId),
                )
                .map((entry) => (
                  <button
                    key={entry.sectionId}
                    type="button"
                    className="text-button"
                    onClick={() => reveal("section", entry.sectionId)}
                  >
                    {local(language, "BRD section", "Sección del BRD")}:{" "}
                    {entry.title}
                  </button>
                ))}
              {requirementQualityCriteria(requirement).map((id) => (
                <button
                  key={id}
                  type="button"
                  className="text-button"
                  onClick={() => reveal("criterion", id)}
                >
                  {qualityCriterionLabel(id, language)}
                </button>
              ))}
            </div>
            {context.sourceSnapshot === "current" && onNavigate ? (
              <button
                type="button"
                className="button"
                onClick={() =>
                  onNavigate({
                    kind: "requirement",
                    id: requirement.requirementId,
                  })
                }
              >
                {local(
                  language,
                  "Review this requirement in the draft",
                  "Revisar este requisito en el borrador",
                )}
              </button>
            ) : null}
          </details>
        ))}
      </details>

      <details className="trace-connections" id={itemId("group", "sections")}>
        <summary>
          {local(
            language,
            "BRD sections and their evidence",
            "Secciones del BRD y su evidencia",
          )}{" "}
          / {sections.length}
        </summary>
        {!sections.length ? (
          <p>
            {local(
              language,
              "BRD section connections appear after drafting.",
              "Las conexiones de las secciones aparecen después de generar el borrador.",
            )}
          </p>
        ) : null}
        {sections.map((section) => (
          <details
            key={section.sectionId}
            className="trace-claim"
            id={itemId("section", section.sectionId)}
          >
            <summary>{section.title}</summary>
            <p className="trace-passage__text">
              {section.content ||
                local(
                  language,
                  "This section is empty.",
                  "Esta sección está vacía.",
                )}
            </p>
            {section.sourceReferences.map((reference, index) => (
              <EvidenceReference
                key={`${reference.chunkId}-${index}`}
                reference={reference}
                context={context}
                language={language}
                onReveal={revealEvidence}
              />
            ))}
            <div className="trace-links">
              {section.requirementIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="text-button"
                  onClick={() => reveal("requirement", id)}
                >
                  {id}
                </button>
              ))}
            </div>
            {!section.sourceReferences.length ? (
              <p className="trace-meta">
                {local(
                  language,
                  "No direct section citation is recorded. Inspect linked requirements for their own evidence.",
                  "No hay una cita directa de la sección. Inspecciona los requisitos vinculados para ver su propia evidencia.",
                )}
              </p>
            ) : null}
            {section.requirementLevel === "Required" ? (
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  reveal("criterion", "required-section-completion")
                }
              >
                {qualityCriterionLabel("required-section-completion", language)}
              </button>
            ) : null}
            {context.sourceSnapshot === "current" && onNavigate ? (
              <p>
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    onNavigate({ kind: "section", id: section.sectionId })
                  }
                >
                  {local(
                    language,
                    "Open this section in the draft",
                    "Abrir esta sección en el borrador",
                  )}
                </button>
              </p>
            ) : null}
          </details>
        ))}
      </details>

      <details className="trace-connections" id={itemId("group", "quality")}>
        <summary>
          {local(
            language,
            "Quality Guide criteria and affected content",
            "Criterios de la Guía de Calidad y contenido afectado",
          )}
        </summary>
        <p>
          {context.quality
            ? local(
                language,
                "Recorded checks for the selected context. Scores do not replace evidence review or human sign-off.",
                "Controles registrados para el contexto seleccionado. Las puntuaciones no sustituyen la revisión de evidencia ni la aprobación humana.",
              )
            : local(
                language,
                "No formal quality review is recorded for this context. The links below explain existing deterministic checks without claiming a reviewed score.",
                "No hay una revisión formal de calidad registrada para este contexto. Los enlaces explican los controles deterministas existentes sin atribuir una puntuación revisada.",
              )}
        </p>
        {[
          "required-section-completion",
          "requirement-traceability",
          "acceptance-criteria-coverage",
          "requirement-testability",
          "nfr-category-coverage",
          "unsupported-requirements",
        ].map((id) => {
          const metric = context.quality?.metrics.find(
            (entry) => entry.metricId === id,
          );
          return (
            <details
              key={id}
              className="trace-claim"
              id={itemId("criterion", id)}
            >
              <summary>{qualityCriterionLabel(id, language)}</summary>
              {metric ? (
                <p>
                  {metric.numerator}/{metric.denominator} /{" "}
                  {local(language, "recorded values", "valores registrados")}
                </p>
              ) : null}
              <div className="trace-links">
                {id === "required-section-completion"
                  ? sections
                      .filter((entry) => entry.requirementLevel === "Required")
                      .map((entry) => (
                        <button
                          type="button"
                          className="text-button"
                          key={entry.sectionId}
                          onClick={() => reveal("section", entry.sectionId)}
                        >
                          {entry.title}
                        </button>
                      ))
                  : requirements
                      .filter((entry) =>
                        requirementQualityCriteria(entry).includes(id),
                      )
                      .map((entry) => (
                        <button
                          type="button"
                          className="text-button"
                          key={entry.requirementId}
                          onClick={() =>
                            reveal("requirement", entry.requirementId)
                          }
                        >
                          {entry.requirementId} / {entry.title}
                        </button>
                      ))}
              </div>
              {metric?.relatedFindingIds.map((findingId) => {
                const finding = context.findings.find(
                  (entry) => entry.findingId === findingId,
                );
                return finding ? (
                  <p key={findingId}>{finding.explanation}</p>
                ) : null;
              })}
            </details>
          );
        })}
        {context.sourceSnapshot === "current" && onNavigate ? (
          <p>
            <button
              type="button"
              className="button"
              onClick={() => onNavigate({ kind: "quality" })}
            >
              {local(
                language,
                "Open quality review and resolution flows",
                "Abrir la revisión de calidad y sus acciones",
              )}
            </button>
          </p>
        ) : null}
      </details>

      <DecisionsTimeline
        key={`${canonicalProject.metadata.projectId}-${initialDecisionVersionId ?? "all"}`}
        project={canonicalProject}
        language={language}
        initialVersionId={initialDecisionVersionId}
        onNavigate={onNavigate}
      />

      <details
        className="trace-connections"
        id={itemId("group", "audit")}
        data-testid="traceability-audit"
      >
        <summary>
          {local(
            language,
            "Inspect the audit trail",
            "Inspeccionar el registro de auditoría",
          )}{" "}
          / {audit.length}{" "}
          {local(language, "saved records", "registros guardados")}
        </summary>
        <p>
          {local(
            language,
            "Actual saved events and document records, across all versions. A version is shown only when the record explicitly identifies one. Repeated records may describe the same operation from different recorded views.",
            "Eventos y registros guardados de todas las versiones. Solo se muestra una versión cuando el registro la identifica explícitamente. Varios registros pueden describir la misma operación desde distintas vistas registradas.",
          )}
        </p>
        {!audit.length ? (
          <p>
            {local(
              language,
              "No audit records have been saved.",
              "No hay registros de auditoría guardados.",
            )}
          </p>
        ) : null}
        <ol className="trace-audit-list">
          {audit.slice(0, auditLimit).map((entry, index) => (
            <li key={`${entry.kind}-${entry.id}-${index}`}>
              <details>
                <summary>
                  <span>
                    {entry.actor ??
                      local(language, "Not recorded", "No registrado")}{" "}
                    / {new Date(entry.timestamp).toLocaleString(language)}
                  </span>
                  <small>
                    {entry.version
                      ? `v${entry.version}`
                      : local(
                          language,
                          "Version not recorded",
                          "Versión no registrada",
                        )}
                  </small>
                </summary>
                <div className="trace-audit__body">
                  <p>
                    {local(language, "Record", "Registro")}: {entry.id}
                  </p>
                  <p>
                    {entry.description ||
                      local(
                        language,
                        "No comment was recorded.",
                        "No se registró un comentario.",
                      )}
                  </p>
                  {entry.affectedId ? (
                    <p>
                      {local(language, "Affected item", "Elemento afectado")}:{" "}
                      {entry.affectedId}
                    </p>
                  ) : null}
                  <dl>
                    {Object.entries(entry.details).map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{value === null ? "—" : String(value)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </details>
            </li>
          ))}
        </ol>
        {auditLimit < audit.length ? (
          <button
            type="button"
            className="button"
            onClick={() => setAuditLimit((previous) => previous + 15)}
          >
            {local(
              language,
              "Show more saved records",
              "Mostrar más registros guardados",
            )}
          </button>
        ) : null}
      </details>
    </section>
  );
}
