"use client";

import { useState } from "react";

import {
  artifactLabel,
  visibleArtifactTitle,
  visibleSectionTitle,
} from "@/lib/product-scope";
import type { CanonicalProject, PRDVersion } from "@/lib/schemas";
import {
  comparePrdVersions,
  type SectionVersionChange,
} from "@/lib/validation/version-changes";

export function VersionChanges({
  changes,
}: {
  changes: SectionVersionChange[];
}) {
  return changes.length ? (
    <div className="version-changes">
      {changes.map((change) => (
        <details key={change.sectionId} className="version-change">
          <summary>
            {visibleSectionTitle(change.title)} · {change.kind}
            {change.citationsChanged ? " · evidence updated" : ""}
          </summary>
          <div className="version-change__comparison">
            <div>
              <h4>Previous content</h4>
              <p>{change.before || "No previous section content."}</p>
            </div>
            <div>
              <h4>Selected version</h4>
              <p>{change.after || "No section content in this version."}</p>
            </div>
          </div>
          {change.requirementChanges.length ? (
            <ul>
              {change.requirementChanges.map((requirement) => (
                <li key={requirement.requirementId}>
                  <strong>
                    {requirement.requirementId} · {requirement.kind}
                    {requirement.citationsChanged ? " · evidence updated" : ""}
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
    <p>No section or requirement changes between these snapshots.</p>
  );
}

export function VersionHistory({
  versions,
  feedback,
  archives = [],
}: {
  versions: PRDVersion[];
  feedback: CanonicalProject["draftFeedback"];
  archives?: CanonicalProject["intakeArchives"];
}) {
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
      aria-label={`${artifactLabel} versions and changes`}
    >
      <div className="panel-heading">
        <div>
          <p className="eyebrow">DOCUMENT HISTORY</p>
          <h2>{artifactLabel} versions & changes</h2>
          <p>Inspect saved drafts and section changes before final export.</p>
        </div>
      </div>
      {current ? (
        <>
          <div className="version-history__selectors">
            <label>
              Saved version
              <select
                value={current.versionId}
                onChange={(event) => {
                  setSelectedId(event.target.value);
                  setBaselineId(null);
                }}
              >
                {versions.map((version) => (
                  <option key={version.versionId} value={version.versionId}>
                    v{version.version} · {version.actor}
                  </option>
                ))}
              </select>
            </label>
            {preceding.length ? (
              <label>
                Compare with
                <select
                  value={previous?.versionId ?? ""}
                  onChange={(event) => setBaselineId(event.target.value)}
                >
                  {preceding.map((version) => (
                    <option key={version.versionId} value={version.versionId}>
                      v{version.version}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>Initial full draft · v{current.version}</p>
            )}
          </div>
          <p>
            <strong>v{current.version}</strong> ·{" "}
            {new Date(current.timestamp).toLocaleString()} · {current.actor}
          </p>
          <p>{current.changeReason}</p>
          <h3>
            {previous
              ? `Changes from v${previous.version} to v${current.version}`
              : `Content added in v${current.version}`}
          </h3>
          <VersionChanges changes={changes} />
          <details className="version-history__snapshot">
            <summary>Read complete saved v{current.version} draft</summary>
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
                        {requirement.requirementId} · {requirement.title}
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
              Feedback on v{current.version} · {entries.length}
            </summary>
            {entries.length ? (
              <ul className="feedback-history">
                {entries.map((entry) => (
                  <li key={entry.feedbackId}>
                    <strong>
                      {entry.actorDisplayName} · {entry.rating}
                    </strong>
                    <small>
                      {entry.sectionId
                        ? `Section: ${current.snapshot.sections.find((section) => section.sectionId === entry.sectionId)?.title ?? entry.sectionId}`
                        : "Complete draft"}
                    </small>
                    {entry.comment ? <p>{entry.comment}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No feedback recorded for this version.</p>
            )}
          </details>
        </>
      ) : (
        <p>
          A complete first draft and its version history will appear after
          generation.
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
  const [open, setOpen] = useState(false);
  return (
    <details
      className="version-history__context"
      data-testid="version-context"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Archived inputs, sources & review</summary>
      {open ? (
        <div className="version-context">
          <p>
            {archive.reason} · {archive.actorDisplayName} ·{" "}
            {new Date(archive.archivedAt).toLocaleString()}
          </p>
          <h3>Business context at this version</h3>
          <dl className="detail-list">
            <div>
              <dt>Project</dt>
              <dd>{archive.metadata.name}</dd>
            </div>
            <div>
              <dt>Product</dt>
              <dd>{archive.metadata.product}</dd>
            </div>
            <div>
              <dt>Output</dt>
              <dd>{archive.metadata.outputLanguage}</dd>
            </div>
            <div>
              <dt>Audience</dt>
              <dd>{archive.metadata.targetAudience.join(", ")}</dd>
            </div>
            <div>
              <dt>Scope notes</dt>
              <dd>
                {archive.metadata.scopeNotes ||
                  "No additional scope notes were recorded."}
              </dd>
            </div>
          </dl>
          <details>
            <summary>Original business notes</summary>
            <p>
              {archive.metadata.notes || "No business notes were recorded."}
            </p>
          </details>
          <h3>Archived source evidence</h3>
          {archive.sources.map((source) => (
            <details className="archived-source" key={source.documentId}>
              <summary>
                {source.filename} · {source.chunks.length} passages
              </summary>
              <p>
                {source.documentId} · {source.authority} ·{" "}
                {source.included
                  ? "Included at this version"
                  : "Excluded at this version"}
              </p>
              <small>
                Content hash: <code>{source.checksum}</code>
              </small>
              {source.chunks.map((chunk) => (
                <article key={chunk.chunkId}>
                  <strong>
                    {chunk.sectionHeading ?? chunk.chunkId}
                    {chunk.pageNumber ? ` · page ${chunk.pageNumber}` : ""}
                  </strong>
                  <p>{chunk.text}</p>
                </article>
              ))}
            </details>
          ))}
          <details>
            <summary>
              Archived discovery decisions ·{" "}
              {archive.clarificationAnswers.length}
            </summary>
            <ul className="archive-decisions">
              {archive.clarificationQuestions.map((question) => (
                <li key={question.questionId}>
                  <strong>{question.question}</strong>
                  <small>
                    {question.targetRole} · {question.status}
                  </small>
                  {archive.clarificationAnswers
                    .filter(
                      (answer) => answer.questionId === question.questionId,
                    )
                    .map((answer) => (
                      <p key={answer.answerId}>
                        {answer.answeredBy}: {answer.response} (
                        {answer.disposition})
                      </p>
                    ))}
                </li>
              ))}
            </ul>
          </details>
          {archive.intakeBlockers.length ? (
            <details>
              <summary>
                Archived critical blockers · {archive.intakeBlockers.length}
              </summary>
              {archive.intakeDraftOverride ? (
                <p>
                  {archive.intakeDraftOverride.actorDisplayName} authorized
                  drafting. The blocker decisions below retain their own status.
                </p>
              ) : null}
              <ul className="archive-decisions">
                {archive.intakeBlockers.map((blocker) => (
                  <li key={blocker.blockerId}>
                    <strong>{blocker.description}</strong>
                    <small>
                      {blocker.targetRole} · {blocker.status}
                    </small>
                    {blocker.resolutions.map((resolution) => (
                      <div key={resolution.resolutionId}>
                        <p>
                          {resolution.actorDisplayName}: {resolution.response}
                        </p>
                        <p>Evidence: {resolution.evidence}</p>
                        {resolution.sourceReferences.map((reference, index) => (
                          <blockquote key={`${reference.chunkId}-${index}`}>
                            {reference.shortEvidenceSnippet}
                            <small>
                              {reference.documentId} · {reference.chunkId}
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
            <summary>Quality review at this version</summary>
            {archive.qualityReport ? (
              <>
                <p>Recorded score: {archive.qualityReport.compositePercent}%</p>
                <ul>
                  {archive.qualityReport.metrics.map((metric) => (
                    <li key={metric.metricId}>
                      {metric.label}: {metric.numerator}/{metric.denominator} ·{" "}
                      {metric.status}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>
                A formal quality review had not been recorded for this version.
              </p>
            )}
            {archive.reviewFindings.map((finding) => (
              <article key={finding.findingId}>
                <strong>
                  {finding.category} · {finding.severity} · {finding.status}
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
