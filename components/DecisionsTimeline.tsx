"use client";

import { useMemo, useState } from "react";
import {
  CanonicalProjectSchema,
  type AuditEvent,
  type CanonicalProject,
  type DecisionKind,
  type DecisionStage,
} from "@/lib/schemas";
import {
  currentDecisionTarget,
  decisionAuthorKey,
  decisionAuthorLabel,
  decisionIdentityLabel,
  decisionKindLabels,
  decisionLabel,
  decisionSnapshotFields,
  decisionStageLabel,
  decisionStageLabels,
  decisionVersion,
  decisionTimelineEvents,
  emptyDecisionFilters,
  filterDecisionHistory,
  supersedingDecision,
  type DecisionFilters,
} from "@/lib/ux/decision-history";
import { interfaceText } from "@/lib/ux/interface-copy";
import type {
  InterfaceLanguage,
  TraceabilityTarget,
} from "@/lib/ux/traceability";
import "@/components/decisions-timeline.css";

const local = (language: InterfaceLanguage, en: string, es: string) =>
  language === "es" ? es : en;
const eventElementId = (eventId: string) => `decision-${eventId}`;
function revealEvent(id: string) {
  const element = document.getElementById(eventElementId(id));
  element?.scrollIntoView({ block: "center", behavior: "smooth" });
  element?.focus({ preventScroll: true });
}

type SnapshotPair = { before: CanonicalProject; after: CanonicalProject };
function SnapshotComparison({
  event,
  language,
}: {
  event: AuditEvent;
  language: InterfaceLanguage;
}) {
  const [snapshots, setSnapshots] = useState<SnapshotPair | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!event.decision) return null;
  const decision = event.decision;
  async function loadSnapshots() {
    setBusy(true);
    setFailed(false);
    try {
      const read = async (reference: typeof decision.beforeSnapshot) => {
        const response = await fetch(
          `/api/projects/${encodeURIComponent(event.projectId)}/versions?decisionSnapshot=${encodeURIComponent(reference.snapshotId)}`,
        );
        const body: unknown = await response.json();
        const data =
          body && typeof body === "object" && "data" in body ? body.data : null;
        if (
          !response.ok ||
          !data ||
          typeof data !== "object" ||
          !("snapshotId" in data) ||
          data.snapshotId !== reference.snapshotId ||
          !("sha256" in data) ||
          data.sha256 !== reference.sha256 ||
          !("project" in data)
        )
          throw new Error("Snapshot unavailable");
        const project = CanonicalProjectSchema.parse(data.project);
        if (project.metadata.projectId !== event.projectId)
          throw new Error("Snapshot unavailable");
        return project;
      };
      const [before, after] = await Promise.all([
        read(decision.beforeSnapshot),
        read(decision.afterSnapshot),
      ]);
      setSnapshots({ before, after });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="decision-comparison">
      {!snapshots ? (
        <button
          type="button"
          className="text-button"
          onClick={() => void loadSnapshots()}
          disabled={busy}
          aria-disabled={busy}
        >
          {busy
            ? local(
                language,
                "Loading saved changes…",
                "Cargando cambios guardados…",
              )
            : local(
                language,
                "Inspect before and after",
                "Consultar antes y después",
              )}
        </button>
      ) : (
        <details open>
          <summary>
            {local(
              language,
              "Before and after this decision",
              "Antes y después de esta decisión",
            )}
          </summary>
          <div className="decision-comparison__columns">
            {(["before", "after"] as const).map((side) => (
              <section key={side}>
                <h4>
                  {side === "before"
                    ? local(language, "Before", "Antes")
                    : local(language, "After", "Después")}
                </h4>
                <dl>
                  {decisionSnapshotFields(
                    snapshots[side],
                    decision.items,
                    language,
                  ).map((field, index) => (
                    <div key={`${field.label}-${index}`}>
                      <dt>{field.label}</dt>
                      <dd>{field.value}</dd>
                    </div>
                  ))}
                </dl>
                <small>
                  {local(language, "Snapshot", "Copia canónica")}:{" "}
                  <code>
                    {
                      decision[
                        side === "before" ? "beforeSnapshot" : "afterSnapshot"
                      ].snapshotId
                    }
                  </code>
                </small>
              </section>
            ))}
          </div>
          {decision.evidence.length ? (
            <details className="decision-snapshot-evidence">
              <summary>
                {local(
                  language,
                  "Original evidence in the saved snapshots",
                  "Evidencia original de las copias guardadas",
                )}
              </summary>
              {decision.evidence.map((reference, index) => {
                const matches = (source: CanonicalProject["sources"][number]) =>
                  source.documentId === reference.documentId &&
                  (!reference.sourceChecksum ||
                    reference.sourceChecksum === source.checksum);
                const source =
                  snapshots.after.sources.find(matches) ??
                  snapshots.before.sources.find(matches);
                const chunk = source?.chunks.find(
                  (entry) => entry.chunkId === reference.chunkId,
                );
                return (
                  <section
                    key={`${reference.documentId}-${reference.chunkId}-${index}`}
                  >
                    <h5>
                      {source?.filename ?? reference.documentId}
                      {reference.chunkId ? ` / ${reference.chunkId}` : ""}
                    </h5>
                    {chunk ? (
                      <blockquote>{chunk.text}</blockquote>
                    ) : (
                      <p>
                        {local(
                          language,
                          "No exact passage is recorded for this reference.",
                          "No hay un pasaje exacto registrado para esta referencia.",
                        )}
                      </p>
                    )}
                  </section>
                );
              })}
            </details>
          ) : null}
        </details>
      )}
      {busy ? (
        <p role="status">
          {local(
            language,
            "Reading the recorded canonical snapshots.",
            "Consultando las copias canónicas registradas.",
          )}
        </p>
      ) : null}
      {failed ? (
        <p role="alert">
          {local(
            language,
            "The saved changes could not be loaded. Try again; no data was changed.",
            "No se pudieron cargar los cambios guardados. Inténtalo de nuevo; no se modificó ningún dato.",
          )}
        </p>
      ) : null}
    </div>
  );
}

export function DecisionsTimeline({
  project,
  language,
  onNavigate,
  initialVersionId,
}: {
  project: CanonicalProject;
  language: InterfaceLanguage;
  onNavigate?: (target: TraceabilityTarget) => void;
  initialVersionId?: string;
}) {
  const [filters, setFilters] = useState<DecisionFilters>(() => ({
    ...emptyDecisionFilters,
    version:
      project.prdVersions.find(
        (version) => version.versionId === initialVersionId,
      )?.version ?? "",
  }));
  const [limit, setLimit] = useState(20);
  const timelineEvents = useMemo(
    () => decisionTimelineEvents(project.auditEvents),
    [project.auditEvents],
  );
  const records = useMemo(
    () => filterDecisionHistory(timelineEvents, filters),
    [timelineEvents, filters],
  );
  const authorOptions = [
    ...new Map(
      timelineEvents.map((event) => [
        decisionAuthorKey(event),
        decisionAuthorLabel(event, language),
      ]),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], language));
  const versions = [
    ...new Set(
      timelineEvents
        .map(decisionVersion)
        .filter((version): version is string => Boolean(version)),
    ),
  ].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  const update = (key: keyof DecisionFilters, value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setLimit(20);
  };
  const followEvent = (id: string) => {
    setFilters({ ...emptyDecisionFilters });
    setLimit(project.auditEvents.length);
    requestAnimationFrame(() => revealEvent(id));
  };
  return (
    <section
      className="decisions-timeline"
      id="trace-group-decisions"
      data-testid="decisions-timeline"
      aria-labelledby="decisions-title"
      tabIndex={-1}
    >
      <header>
        <h3 id="decisions-title">
          {local(language, "Decisions", "Decisiones")}
        </h3>
        <p>
          {local(
            language,
            "Recorded decisions and proposals across versions. Saved wording is preserved. A locally declared identity does not establish authentication or approval.",
            "Decisiones y propuestas registradas entre versiones. Se conserva el texto guardado. Una identidad local declarada no acredita autenticación ni aprobación.",
          )}
        </p>
      </header>
      <div className="decision-filters">
        <label>
          {local(language, "Author", "Autor")}
          <select
            value={filters.author}
            onChange={(event) => update("author", event.target.value)}
          >
            <option value="">
              {local(language, "All authors", "Todos los autores")}
            </option>
            {authorOptions.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {local(language, "Stage", "Etapa")}
          <select
            value={filters.stage}
            onChange={(event) => update("stage", event.target.value)}
          >
            <option value="">
              {local(language, "All stages", "Todas las etapas")}
            </option>
            {(Object.keys(decisionStageLabels) as DecisionStage[]).map(
              (stage) => (
                <option key={stage} value={stage}>
                  {decisionStageLabel(stage, language)}
                </option>
              ),
            )}
          </select>
        </label>
        <label>
          {local(language, "Type", "Tipo")}
          <select
            value={filters.kind}
            onChange={(event) => update("kind", event.target.value)}
          >
            <option value="">
              {local(language, "All types", "Todos los tipos")}
            </option>
            {(Object.keys(decisionKindLabels) as DecisionKind[]).map((kind) => (
              <option key={kind} value={kind}>
                {decisionLabel(kind, language)}
              </option>
            ))}
            <option value="legacy">{decisionLabel(undefined, language)}</option>
          </select>
        </label>
        <label>
          {local(language, "From date (UTC)", "Desde (UTC)")}
          <input
            type="date"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) => update("from", event.target.value)}
          />
        </label>
        <label>
          {local(language, "Through date (UTC)", "Hasta (UTC)")}
          <input
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) => update("to", event.target.value)}
          />
        </label>
        <label>
          {local(language, "Version", "Versión")}
          <select
            value={filters.version}
            onChange={(event) => update("version", event.target.value)}
          >
            <option value="">
              {local(language, "All versions", "Todas las versiones")}
            </option>
            {versions.map((version) => (
              <option key={version} value={version}>
                v{version}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="decision-results">
        <p role="status">
          {records.length}{" "}
          {local(language, "recorded events", "eventos registrados")}
        </p>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setFilters({ ...emptyDecisionFilters });
            setLimit(20);
          }}
        >
          {local(language, "Clear filters", "Limpiar filtros")}
        </button>
      </div>
      {!records.length ? (
        <p>
          {local(
            language,
            "No recorded decisions match these filters.",
            "No hay decisiones registradas que coincidan con estos filtros.",
          )}
        </p>
      ) : null}
      <ol className="decision-list">
        {records.slice(0, limit).map((event) => {
          const decision = event.decision;
          const superseding = supersedingDecision(
            project.auditEvents,
            event.eventId,
          );
          const version = decisionVersion(event);
          const isProposal = decision?.kind === "proposal";
          const origin = isProposal
            ? local(
                language,
                "Proposal; not a human decision",
                "Propuesta; no es una decisión humana",
              )
            : event.actorType === "Human"
              ? local(language, "Human record", "Registro humano")
              : event.actorType === "Model"
                ? local(language, "Model record", "Registro del modelo")
                : local(language, "System record", "Registro del sistema");
          return (
            <li key={event.eventId}>
              <article
                id={eventElementId(event.eventId)}
                tabIndex={-1}
                className={
                  superseding
                    ? "decision-entry decision-entry--superseded"
                    : "decision-entry"
                }
              >
                <div className="decision-entry__heading">
                  <h4>{decisionLabel(decision?.kind, language)}</h4>
                  <time dateTime={event.timestamp}>
                    {new Date(event.timestamp).toLocaleString(language)}
                  </time>
                </div>
                <p className="decision-entry__origin">
                  <strong>{origin}</strong>
                  {superseding
                    ? ` / ${local(language, "Superseded", "Sustituida")}`
                    : ""}{" "}
                  /{" "}
                  {version
                    ? `v${version}`
                    : local(
                        language,
                        "Version not recorded",
                        "Versión no registrada",
                      )}
                </p>
                <p>
                  {decisionAuthorLabel(event, language)} /{" "}
                  {decisionIdentityLabel(event, language)} /{" "}
                  {decisionStageLabel(decision?.stage, language)}
                </p>
                <p>
                  <strong>
                    {local(language, "What was recorded", "Qué se registró")}
                    :{" "}
                  </strong>
                  {decision
                    ? interfaceText(language, decision.summary)
                    : event.reason}
                </p>
                {decision ? (
                  <p>
                    <strong>{local(language, "Rationale", "Motivo")}: </strong>
                    {event.actorType !== "Human" ||
                    event.metadata.generatedRationale === true
                      ? interfaceText(language, decision.rationale)
                      : decision.rationale}
                  </p>
                ) : (
                  <p className="trace-meta">
                    {local(
                      language,
                      "This historical event has no structured decision or canonical change references. Missing fields have not been inferred.",
                      "Este evento histórico no tiene una decisión estructurada ni referencias de cambios canónicos. No se han inferido los datos que faltan.",
                    )}
                  </p>
                )}
                {decision?.proposedContent?.length ? (
                  <section
                    className="decision-proposal"
                    aria-label={local(
                      language,
                      "Original AI proposal",
                      "Propuesta original de IA",
                    )}
                  >
                    <h5>
                      {local(
                        language,
                        "Proposed by AI; requires human review",
                        "Propuesto por IA; requiere revisión humana",
                      )}
                    </h5>
                    {decision.proposedContent.map((proposal, index) => (
                      <div key={`${proposal.questionId}-${index}`}>
                        <strong>{proposal.questionId}</strong>
                        <p>{proposal.text}</p>
                        <small>
                          {local(language, "Recorded basis", "Base registrada")}
                          : {proposal.basis}
                        </small>
                      </div>
                    ))}
                  </section>
                ) : null}
                <div className="decision-entry__links">
                  {decision?.items.map((item) => {
                    const target = currentDecisionTarget(project, item);
                    return target && onNavigate ? (
                      <button
                        type="button"
                        className="text-button"
                        key={`${item.kind}-${item.id}`}
                        onClick={() => onNavigate(target)}
                      >
                        {local(
                          language,
                          "Open current item",
                          "Abrir elemento actual",
                        )}
                        : {item.id}
                      </button>
                    ) : (
                      <span
                        key={`${item.kind}-${item.id}`}
                        className="trace-meta"
                      >
                        {local(
                          language,
                          "Related item",
                          "Elemento relacionado",
                        )}
                        : {item.id}
                      </span>
                    );
                  })}
                  {decision?.supersedesEventId ? (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => followEvent(decision.supersedesEventId!)}
                    >
                      {local(
                        language,
                        "View superseded decision",
                        "Ver decisión sustituida",
                      )}
                    </button>
                  ) : null}
                  {superseding ? (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => followEvent(superseding.eventId)}
                    >
                      {local(language, "View replacement", "Ver sustitución")}
                    </button>
                  ) : null}
                  {decision?.proposalEventId ? (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => followEvent(decision.proposalEventId!)}
                    >
                      {local(
                        language,
                        "View original proposal",
                        "Ver propuesta original",
                      )}
                    </button>
                  ) : null}
                </div>
                {decision ? (
                  <SnapshotComparison event={event} language={language} />
                ) : null}
                <details className="decision-provenance">
                  <summary>
                    {local(
                      language,
                      "Recorded references",
                      "Referencias registradas",
                    )}
                  </summary>
                  <dl>
                    <div>
                      <dt>{local(language, "Event", "Evento")}</dt>
                      <dd>{event.eventId}</dd>
                    </div>
                    <div>
                      <dt>{local(language, "Project", "Proyecto")}</dt>
                      <dd>{event.projectId}</dd>
                    </div>
                    <div>
                      <dt>
                        {local(
                          language,
                          "Author identifier",
                          "Identificador del autor",
                        )}
                      </dt>
                      <dd>
                        {event.actorId ||
                          local(language, "Not recorded", "No registrado")}
                      </dd>
                    </div>
                    <div>
                      <dt>{local(language, "Correlation", "Correlación")}</dt>
                      <dd>{event.correlationId}</dd>
                    </div>
                  </dl>
                  {decision?.evidence.length ? (
                    <ul>
                      {decision.evidence.map((evidence, index) => (
                        <li
                          key={`${evidence.documentId}-${evidence.chunkId}-${index}`}
                        >
                          <span>
                            {evidence.documentId}
                            {evidence.chunkId ? ` / ${evidence.chunkId}` : ""}
                          </span>
                          {evidence.sourceChecksum ? (
                            <small>
                              {local(
                                language,
                                "Recorded source hash",
                                "Huella registrada de la fuente",
                              )}
                              : <code>{evidence.sourceChecksum}</code>
                            </small>
                          ) : null}
                          {onNavigate &&
                          project.sources.some(
                            (source) =>
                              source.documentId === evidence.documentId &&
                              source.checksum === evidence.sourceChecksum &&
                              (!evidence.chunkId ||
                                source.chunks.some(
                                  (chunk) => chunk.chunkId === evidence.chunkId,
                                )),
                          ) ? (
                            <button
                              type="button"
                              className="text-button"
                              onClick={() =>
                                onNavigate({
                                  kind: "source",
                                  id: evidence.documentId,
                                  chunkId: evidence.chunkId ?? undefined,
                                })
                              }
                            >
                              {local(
                                language,
                                "Open matching source",
                                "Abrir fuente coincidente",
                              )}
                            </button>
                          ) : null}
                          <p className="trace-meta">
                            {local(
                              language,
                              "This reference belongs to the recorded snapshot; current source content may differ.",
                              "Esta referencia pertenece a la copia registrada; la fuente actual puede haber cambiado.",
                            )}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>
                      {local(
                        language,
                        "Evidence references not recorded.",
                        "Referencias de evidencia no registradas.",
                      )}
                    </p>
                  )}
                </details>
              </article>
            </li>
          );
        })}
      </ol>
      {limit < records.length ? (
        <button
          type="button"
          className="text-button"
          onClick={() => setLimit((previous) => previous + 20)}
        >
          {local(language, "Show more decisions", "Mostrar más decisiones")}
        </button>
      ) : null}
    </section>
  );
}
