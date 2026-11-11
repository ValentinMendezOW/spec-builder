"use client";

import {
  useInterfaceLanguage,
  useInterfaceText,
} from "@/components/InterfaceLanguage";

import { useState } from "react";

import {
  artifactLabel,
  visibleArtifactTitle,
  visibleSectionTitle,
} from "@/lib/product-scope";
import type { AuditEvent, CanonicalProject, PRDVersion } from "@/lib/schemas";
import { recordedVersionActor } from "@/lib/ux/decision-history";
import {
  comparePrdVersions,
  type SectionVersionChange,
} from "@/lib/validation/version-changes";

export function VersionChanges({
  changes,
}: {
  changes: SectionVersionChange[];
}) {
  const ui = useInterfaceText();
  return changes.length ? (
    <div className="version-changes">
      {changes.map((change) => (
        <details key={change.sectionId} className="version-change">
          <summary>
            {visibleSectionTitle(change.title)} / {ui(change.kind)}
            {change.citationsChanged ? ui(" / evidence updated") : ""}
          </summary>
          <div className="version-change__comparison">
            <div>
              <h4>{ui("Previous content")}</h4>
              <p>{change.before || ui("No previous section content.")}</p>
            </div>
            <div>
              <h4>{ui("Selected version")}</h4>
              <p>{change.after || ui("No section content in this version.")}</p>
            </div>
          </div>
          {change.requirementChanges.length ? (
            <ul>
              {change.requirementChanges.map((requirement) => (
                <li key={requirement.requirementId}>
                  <strong>
                    {requirement.requirementId} / {ui(requirement.kind)}
                    {requirement.citationsChanged
                      ? ui(" / evidence updated")
                      : ""}
                  </strong>
                  <div className="version-change__comparison">
                    <p>{requirement.before || "No previous requirement."}</p>
                    <p>{requirement.after || "Requirement removed."}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </details>
      ))}
    </div>
  ) : (
    <p>{ui("No section or requirement changes between these snapshots.")}</p>
  );
}

export function VersionHistory({
  versions,
  feedback,
  archives = [],
  auditEvents = [],
  onInspectDecisions,
}: {
  versions: PRDVersion[];
  feedback: CanonicalProject["draftFeedback"];
  archives?: CanonicalProject["intakeArchives"];
  auditEvents?: AuditEvent[];
  onInspectDecisions?: (versionId: string) => void;
}) {
  const ui = useInterfaceText();
  const { language } = useInterfaceLanguage();
  const local = (en: string, es: string) => (language === "es" ? es : en);
  const author = (version: PRDVersion) =>
    recordedVersionActor(auditEvents, version) ??
    local("Not recorded", "No registrado");
  const [selectedId, setSelectedId] = useState(
    versions.at(-1)?.versionId ?? "",
  );
  const [baselineId, setBaselineId] = useState<string | null>(null);
  const current =
    versions.find((version) => version.versionId === selectedId) ??
    versions.at(-1);
  const currentIndex = current
    ? versions.findIndex((version) => version.versionId === current.versionId)
    : -1;
  const preceding = versions.slice(0, currentIndex);
  const previous =
    preceding.find(
      (version) =>
        version.versionId === (baselineId ?? current?.previousVersionId),
    ) ??
    preceding.at(-1) ??
    null;
  const entries = feedback.filter(
    (entry) => entry.versionId === current?.versionId,
  );
  const changes = current ? comparePrdVersions(previous, current) : [];
  const archive = archives.find(
    (entry) => entry.versionId === current?.versionId,
  );

  return (
    <section
      className="card version-history"
      data-testid="version-history"
      aria-label={ui(`${artifactLabel} versions and changes`)}
    >
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{ui("DOCUMENT HISTORY")}</p>
          <h2>
            {artifactLabel} {ui(" versions & changes")}
          </h2>
          <p>
            {ui(
              "Inspect saved drafts and section changes before final export.",
            )}
          </p>
        </div>
      </div>
      {current ? (
        <>
          <div className="version-history__selectors">
            <label>
              {ui(" Saved version ")}
              <select
                value={current.versionId}
                onChange={(event) => {
                  setSelectedId(event.target.value);
                  setBaselineId(null);
                }}
              >
                {versions.map((version) => (
                  <option key={version.versionId} value={version.versionId}>
                    {ui(" v")}
                    {version.version} / {author(version)}
                  </option>
                ))}
              </select>
            </label>
            {preceding.length ? (
              <label>
                {ui(" Compare with ")}
                <select
                  value={previous?.versionId ?? ""}
                  onChange={(event) => setBaselineId(event.target.value)}
                >
                  {preceding.map((version) => (
                    <option key={version.versionId} value={version.versionId}>
                      {ui(" v")}
                      {version.version}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>
                {ui("Initial full draft / v")}
                {current.version}
              </p>
            )}
          </div>
          <p>
            <strong>
              {ui("v")}
              {current.version}
            </strong>{" "}
            / {new Date(current.timestamp).toLocaleString(language)} /{" "}
            {author(current)}
          </p>
          <p>{current.changeReason}</p>
          {current.actor ? (
            <details className="version-history__attribution">
              <summary>
                {local(
                  "Original recorded attribution",
                  "Atribución original registrada",
                )}
              </summary>
              <p>{current.actor}</p>
              <small>
                {local(
                  "Historical text retained as recorded; this is not a verified author identity.",
                  "Texto histórico conservado tal como se registró; no es una identidad de autor verificada.",
                )}
              </small>
            </details>
          ) : null}
          {onInspectDecisions ? (
            <button
              type="button"
              className="button"
              data-testid="version-decisions"
              onClick={() => onInspectDecisions(current.versionId)}
            >
              {local(
                "View decisions for this version",
                "Ver decisiones de esta versión",
              )}
            </button>
          ) : null}
          <h3>
            {previous
              ? ui(`Changes from v${previous.version} to v${current.version}`)
              : ui(`Content added in v${current.version}`)}
          </h3>
          <VersionChanges changes={changes} />
          <details className="version-history__snapshot">
            <summary>
              {ui("Read complete saved v")}
              {current.version} {ui(" draft")}
            </summary>
            <h3>{visibleArtifactTitle(current.snapshot.title)}</h3>
            {current.snapshot.sections.map((section) => (
              <article key={section.sectionId}>
                <h4>{visibleSectionTitle(section.title)}</h4>
                <p>{section.content || "No section content."}</p>
                {current.snapshot.requirements
                  .filter((requirement) =>
                    section.requirementIds.includes(requirement.requirementId),
                  )
                  .map((requirement) => (
                    <div key={requirement.requirementId}>
                      <strong>
                        {requirement.requirementId} / {requirement.title}
                      </strong>
                      <p>{requirement.requirementStatement}</p>
                      <ul>
                        {requirement.acceptanceCriteria.map((criterion) => (
                          <li key={criterion.criterionId}>
                            {criterion.statement}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </article>
            ))}
          </details>
          {archive ? (
            <VersionArchive key={archive.archiveId} archive={archive} />
          ) : null}
          <details className="version-history__feedback">
            <summary>
              {ui(" Feedback on v")}
              {current.version} / {entries.length}
            </summary>
            {entries.length ? (
              <ul className="feedback-history">
                {entries.map((entry) => (
                  <li key={entry.feedbackId}>
                    <strong>
                      {entry.actorDisplayName} / {ui(entry.rating)}
                    </strong>
                    <small>
                      {entry.sectionId
                        ? ui(
                            `Section: ${current.snapshot.sections.find((section) => section.sectionId === entry.sectionId)?.title ?? entry.sectionId}`,
                          )
                        : ui("Complete draft")}
                    </small>
                    {entry.comment ? <p>{entry.comment}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{ui("No feedback recorded for this version.")}</p>
            )}
          </details>
        </>
      ) : (
        <p>
          {ui(
            " A complete first draft and its version history will appear after generation. ",
          )}
        </p>
      )}
    </section>
  );
}

function VersionArchive({
  archive,
}: {
  archive: CanonicalProject["intakeArchives"][number];
}) {
  const ui = useInterfaceText();
  const [open, setOpen] = useState(false);
  return (
    <details
      className="version-history__context"
      data-testid="version-context"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{ui("Archived inputs, sources & review")}</summary>
      {open ? (
        <div className="version-context">
          <p>
            {archive.reason} / {archive.actorDisplayName} /{" "}
            {new Date(archive.archivedAt).toLocaleString()}
          </p>
          <h3>{ui("Business context at this version")}</h3>
          <dl className="detail-list">
            <div>
              <dt>{ui("Project")}</dt>
              <dd>{archive.metadata.name}</dd>
            </div>
            <div>
              <dt>{ui("Product")}</dt>
              <dd>{archive.metadata.product}</dd>
            </div>
            <div>
              <dt>{ui("Output")}</dt>
              <dd>{archive.metadata.outputLanguage}</dd>
            </div>
            <div>
              <dt>{ui("Audience")}</dt>
              <dd>{archive.metadata.targetAudience.join(", ")}</dd>
            </div>
            <div>
              <dt>{ui("Scope notes")}</dt>
              <dd>
                {archive.metadata.scopeNotes ||
                  "No additional scope notes were recorded."}
              </dd>
            </div>
          </dl>
          <details>
            <summary>{ui("Original business notes")}</summary>
            <p>
              {archive.metadata.notes || "No business notes were recorded."}
            </p>
          </details>
          <h3>{ui("Archived source evidence")}</h3>
          {archive.sources.map((source) => (
            <details className="archived-source" key={source.documentId}>
              <summary>
                {source.filename} / {source.chunks.length} {ui(" passages ")}
              </summary>
              <p>
                {source.documentId} / {ui(source.authority)} /{" "}
                {source.included
                  ? ui("Included at this version")
                  : ui("Excluded at this version")}
              </p>
              <small>
                {ui(" Content hash: ")}
                <code>{source.checksum}</code>
              </small>
              {source.chunks.map((chunk) => (
                <article key={chunk.chunkId}>
                  <strong>
                    {chunk.sectionHeading ?? chunk.chunkId}
                    {chunk.pageNumber ? ui(` / page ${chunk.pageNumber}`) : ""}
                  </strong>
                  <p>{chunk.text}</p>
                </article>
              ))}
            </details>
          ))}
          <details>
            <summary>
              {ui(" Archived discovery decisions /")}{" "}
              {archive.clarificationAnswers.length}
            </summary>
            <ul className="archive-decisions">
              {archive.clarificationQuestions.map((question) => (
                <li key={question.questionId}>
                  <strong>{question.question}</strong>
                  <small>
                    {ui(question.targetRole)} / {ui(question.status)}
                  </small>
                  {archive.clarificationAnswers
                    .filter(
                      (answer) => answer.questionId === question.questionId,
                    )
                    .map((answer) => (
                      <p key={answer.answerId}>
                        {answer.answeredBy}: {answer.response} (
                        {ui(answer.disposition)})
                      </p>
                    ))}
                </li>
              ))}
            </ul>
          </details>
          {archive.intakeBlockers.length ? (
            <details>
              <summary>
                {ui(" Archived critical blockers / ")}
                {archive.intakeBlockers.length}
              </summary>
              {archive.intakeDraftOverride ? (
                <p>
                  {archive.intakeDraftOverride.actorDisplayName}{" "}
                  {ui(
                    " authorized drafting. The blocker decisions below retain their own status. ",
                  )}
                </p>
              ) : null}
              <ul className="archive-decisions">
                {archive.intakeBlockers.map((blocker) => (
                  <li key={blocker.blockerId}>
                    <strong>{blocker.description}</strong>
                    <small>
                      {ui(blocker.targetRole)} / {ui(blocker.status)}
                    </small>
                    {blocker.resolutions.map((resolution) => (
                      <div key={resolution.resolutionId}>
                        <p>
                          {resolution.actorDisplayName}: {resolution.response}
                        </p>
                        <p>
                          {ui("Evidence: ")}
                          {resolution.evidence}
                        </p>
                        {resolution.sourceReferences.map((reference, index) => (
                          <blockquote key={`${reference.chunkId}-${index}`}>
                            {reference.shortEvidenceSnippet}
                            <small>
                              {reference.documentId} / {reference.chunkId}
                            </small>
                          </blockquote>
                        ))}
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <details>
            <summary>{ui("Quality review at this version")}</summary>
            {archive.qualityReport ? (
              <>
                <p>
                  {ui("Recorded score: ")}
                  {archive.qualityReport.compositePercent}%
                </p>
                <ul>
                  {archive.qualityReport.metrics.map((metric) => (
                    <li key={metric.metricId}>
                      {ui(metric.label)}: {metric.numerator}/
                      {metric.denominator} / {ui(metric.status)}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>
                {ui(
                  " A formal quality review had not been recorded for this version. ",
                )}
              </p>
            )}
            {archive.reviewFindings.map((finding) => (
              <article key={finding.findingId}>
                <strong>
                  {ui(finding.category)} / {ui(finding.severity)} /{" "}
                  {ui(finding.status)}
                </strong>
                <p>{finding.explanation}</p>
                <ul>
                  {finding.evidence.map((evidence) => (
                    <li key={evidence}>{evidence}</li>
                  ))}
                </ul>
              </article>
            ))}
          </details>
        </div>
      ) : null}
    </details>
  );
}
