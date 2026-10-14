"use client";

import { useState } from "react";
import type { z } from "zod";

import type { ResolveIntakeBlockerPayloadSchema } from "@/lib/api/intake-payloads";
import type {
  IntakeBlocker,
  IntakeDraftOverride,
  ExportApprovalDecision,
  SourceDocument,
  SourceReference,
} from "@/lib/schemas";

type ResolutionInput = z.infer<typeof ResolveIntakeBlockerPayloadSchema>;
type Question = { id: string; title: string; owner: string; status: string };
type Answer = {
  questionId: string;
  disposition: string;
  response: string;
  answeredBy: string;
};

function evidenceChoices(blocker: IntakeBlocker, sources: SourceDocument[]) {
  const choices = new Map<
    string,
    { name: string; reference: SourceReference }
  >();
  for (const source of sources) {
    if (!source.included || source.extractionStatus !== "Extracted") continue;
    for (const chunk of source.chunks) {
      const snippets = [
        chunk.text.slice(0, 500).trim(),
        ...blocker.sourceReferences
          .filter(
            (reference) =>
              reference.documentId === source.documentId &&
              reference.chunkId === chunk.chunkId,
          )
          .map((reference) => reference.shortEvidenceSnippet),
      ];
      for (const snippet of snippets) {
        if (!snippet || !chunk.text.includes(snippet)) continue;
        const reference: SourceReference = {
          documentId: source.documentId,
          chunkId: chunk.chunkId,
          pageNumber: chunk.pageNumber,
          sectionHeading: chunk.sectionHeading,
          sourceAuthority: source.authority,
          shortEvidenceSnippet: snippet,
        };
        choices.set(
          JSON.stringify([source.documentId, chunk.chunkId, snippet]),
          { name: source.filename, reference },
        );
      }
    }
  }
  return [...choices.entries()].map(([key, value]) => ({ key, ...value }));
}

function BlockerEntry({
  blocker,
  question,
  answer,
  sources,
  persona,
  disabled,
  locked,
  onQuestion,
  onSave,
}: {
  blocker: IntakeBlocker;
  question: Question | undefined;
  answer: Answer | undefined;
  sources: SourceDocument[];
  persona: string;
  disabled: boolean;
  locked: boolean;
  onQuestion: (id: string) => void;
  onSave: (input: ResolutionInput) => Promise<boolean>;
}) {
  const [response, setResponse] = useState("");
  const [evidence, setEvidence] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const choices = evidenceChoices(blocker, sources);
  const valid =
    response.trim().length >= 10 && evidence.trim().length >= 10 && confirmed;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || disabled || locked) return;
    await onSave({
      blockerId: blocker.blockerId,
      inputFingerprint: blocker.inputFingerprint,
      response: response.trim(),
      evidence: evidence.trim(),
      sourceReferences: choices
        .filter((choice) => selected.includes(choice.key))
        .map((choice) => choice.reference),
      confirmed: true,
    });
  }

  return (
    <article
      className="intake-blocker"
      data-testid={`intake-blocker-${blocker.blockerId}`}
    >
      <div className="intake-blocker__heading">
        <h3>{blocker.description}</h3>
        <strong
          className={`intake-blocker__status intake-blocker__status--${blocker.status.toLowerCase()}`}
        >
          {blocker.status}
        </strong>
      </div>
      <p className="intake-blocker__owner">
        Accountable role: {blocker.targetRole}
      </p>
      {question ? (
        <div className="intake-blocker__question">
          <button
            className="button button--quiet intake-blocker__question-link"
            type="button"
            disabled={disabled}
            onClick={() => onQuestion(question.id)}
          >
            {question.title}
          </button>
          <p>
            Question: {question.status} · Current human disposition:{" "}
            {answer?.disposition ?? "No response recorded"}
          </p>
          {answer ? (
            <details>
              <summary>Inspect {answer.answeredBy}&apos;s response</summary>
              <p>{answer.response}</p>
            </details>
          ) : null}
        </div>
      ) : (
        <p>
          The linked clarification is unavailable. Review this blocker before
          drafting.
        </p>
      )}
      {blocker.sourceReferences.length ? (
        <details className="question-evidence">
          <summary>Inspect blocker evidence</summary>
          {blocker.sourceReferences.map((reference, index) => (
            <blockquote
              key={`${reference.documentId}-${reference.chunkId}-${index}`}
            >
              {reference.shortEvidenceSnippet}
              <small>
                {sources.find(
                  (source) => source.documentId === reference.documentId,
                )?.filename ?? reference.documentId}{" "}
                · {reference.chunkId}
              </small>
            </blockquote>
          ))}
        </details>
      ) : null}
      {blocker.resolutions.length ? (
        <details className="intake-blocker__history">
          <summary>
            Human resolution history · {blocker.resolutions.length}
          </summary>
          {blocker.resolutions.map((resolution) => (
            <div key={resolution.resolutionId}>
              <strong>
                {resolution.actorDisplayName} ·{" "}
                {new Date(resolution.resolvedAt).toLocaleString()}
                {resolution.artifactVersion
                  ? ` · Recorded from draft v${resolution.artifactVersion}`
                  : ""}
              </strong>
              <p>{resolution.response}</p>
              <p>
                <strong>Evidence: </strong>
                {resolution.evidence}
              </p>
              {resolution.sourceReferences.map((reference, index) => (
                <blockquote
                  key={`${reference.documentId}-${reference.chunkId}-${index}`}
                >
                  {reference.shortEvidenceSnippet}
                  <small>{reference.chunkId}</small>
                </blockquote>
              ))}
            </div>
          ))}
        </details>
      ) : null}
      {blocker.status === "Open" && !locked ? (
        <details className="intake-blocker__resolution">
          <summary>Record a human resolution</summary>
          <form onSubmit={(event) => void save(event)}>
            <label>
              Resolution explanation
              <textarea
                rows={3}
                maxLength={4000}
                value={response}
                disabled={disabled}
                onChange={(event) => {
                  setResponse(event.target.value);
                  setConfirmed(false);
                }}
              />
            </label>
            <label>
              Evidence for this decision
              <textarea
                rows={3}
                maxLength={4000}
                value={evidence}
                disabled={disabled}
                placeholder="Identify the accountable decision, reviewed source, or confirmed scope boundary."
                onChange={(event) => {
                  setEvidence(event.target.value);
                  setConfirmed(false);
                }}
              />
            </label>
            {choices.length ? (
              <details className="intake-blocker__source-selection">
                <summary>Add supporting source passages (optional)</summary>
                {choices.map((choice) => (
                  <label key={choice.key}>
                    <input
                      type="checkbox"
                      disabled={
                        disabled ||
                        (!selected.includes(choice.key) &&
                          selected.length >= 50)
                      }
                      checked={selected.includes(choice.key)}
                      onChange={(event) => {
                        setSelected((previous) =>
                          event.target.checked
                            ? [...previous, choice.key]
                            : previous.filter((key) => key !== choice.key),
                        );
                        setConfirmed(false);
                      }}
                    />
                    <span>
                      <strong>
                        {choice.name}
                        {choice.reference.sectionHeading
                          ? ` · ${choice.reference.sectionHeading}`
                          : ""}
                      </strong>
                      <span>{choice.reference.shortEvidenceSnippet}</span>
                    </span>
                  </label>
                ))}
              </details>
            ) : null}
            <label className="intake-blocker__confirmation">
              <input
                type="checkbox"
                disabled={disabled}
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              I confirm this explanation and evidence resolve this specific
              blocker.
            </label>
            <p>
              Recorded as {persona}. The linked question and this blocker will
              receive the human decision.
            </p>
            <button
              className="button button--primary"
              type="submit"
              disabled={disabled || !valid}
            >
              Record blocker resolution
            </button>
          </form>
        </details>
      ) : null}
    </article>
  );
}

export function IntakeBlockerReview({
  blockers,
  descriptions,
  questions,
  answers,
  sources,
  draftOverride,
  persona,
  disabled,
  locked,
  hasDraft,
  onQuestion,
  onSave,
  onStartNewVersion,
  onReviewDraft,
  canAuthorizeDraft,
  onAuthorizeDraft,
  reconciliationFindings,
  exportDecision,
  draftVersion,
}: {
  blockers: IntakeBlocker[];
  descriptions: string[];
  questions: Question[];
  answers: Answer[];
  sources: SourceDocument[];
  draftOverride: IntakeDraftOverride | null;
  persona: string;
  disabled: boolean;
  locked: boolean;
  hasDraft: boolean;
  onQuestion: (id: string) => void;
  onSave: (input: ResolutionInput) => Promise<boolean>;
  onStartNewVersion: () => void;
  onReviewDraft: () => void;
  canAuthorizeDraft: boolean;
  onAuthorizeDraft: () => void;
  reconciliationFindings: Array<{
    id: string;
    title: string;
    description: string;
    remediation?: string;
  }>;
  exportDecision: ExportApprovalDecision;
  draftVersion: string | null;
}) {
  const untracked = descriptions.filter(
    (description) =>
      !blockers.some((blocker) => blocker.description === description),
  );
  if (!blockers.length && !untracked.length) return null;
  const open =
    blockers.filter((blocker) => blocker.status === "Open").length +
    untracked.length;
  const resolved = blockers.filter(
    (blocker) => blocker.status === "Resolved",
  ).length;
  return (
    <section
      className="card intake-blocker-review"
      aria-label="Critical blocker review"
      data-testid="readiness-blockers"
      id="intake-blocker-review"
      tabIndex={-1}
    >
      <div className="panel-heading">
        <div>
          <h2>Critical blockers</h2>
          {draftVersion ? <small>Reviewing draft v{draftVersion}</small> : null}
          <p>
            {open} open · {resolved} resolved. Review the accountable input and
            record each resolution explicitly.
          </p>
        </div>
      </div>
      {canAuthorizeDraft ? (
        <div className="intake-blocker-review__draft-permission">
          <p>
            You can authorize an early draft while these blockers retain their
            own Open status. Each resolution and final sign-off remain separate
            human decisions.
          </p>
          <button
            className="button button--secondary"
            type="button"
            disabled={disabled}
            data-testid="approve-critical-and-continue"
            onClick={onAuthorizeDraft}
          >
            Approve and continue
          </button>
        </div>
      ) : null}
      {draftOverride ? (
        <p className="intake-blocker-review__draft-permission">
          {draftOverride.actorDisplayName} authorized drafting with open
          blockers. The blocker records remain available for review.
        </p>
      ) : null}
      {locked ? (
        <div className="intake-blocker-review__locked">
          <p>
            This intake is preserved with the approved draft. Start a new
            version to record further intake resolutions.
          </p>
          <button
            className="button button--quiet"
            type="button"
            disabled={disabled}
            onClick={onStartNewVersion}
          >
            Start new version
          </button>
        </div>
      ) : hasDraft ? (
        <div className="intake-blocker-review__draft-permission">
          <p>
            A saved resolution creates another draft version. Reconcile the
            draft with the human decision and complete a fresh quality review
            before sign-off.
          </p>
          <button
            className="button button--quiet"
            type="button"
            disabled={disabled}
            onClick={onReviewDraft}
          >
            Review the draft
          </button>
        </div>
      ) : null}
      {reconciliationFindings.length ? (
        <div className="intake-blocker-review__reconciliation">
          <h3>Draft reconciliation required</h3>
          {reconciliationFindings.map((finding) => (
            <article key={finding.id}>
              <strong>{finding.title}</strong>
              <p>{finding.description}</p>
              {finding.remediation ? <p>{finding.remediation}</p> : null}
            </article>
          ))}
        </div>
      ) : null}
      {hasDraft && !exportDecision.allowed ? (
        <p className="intake-blocker-review__export-lock" role="status">
          Final exports locked. {exportDecision.reason}
        </p>
      ) : null}
      {blockers.map((blocker) => (
        <BlockerEntry
          key={`${blocker.blockerId}-${blocker.inputFingerprint}-${blocker.status}-${blocker.resolutions.at(-1)?.resolutionId ?? "open"}`}
          blocker={blocker}
          question={questions.find(
            (question) => question.id === blocker.questionId,
          )}
          answer={answers.findLast(
            (answer) => answer.questionId === blocker.questionId,
          )}
          sources={sources}
          persona={persona}
          disabled={disabled}
          locked={locked}
          onQuestion={onQuestion}
          onSave={onSave}
        />
      ))}
      {untracked.map((description, index) => (
        <article className="intake-blocker" key={`${description}-${index}`}>
          <h3>{description}</h3>
          <p>
            Open · A linked blocker record is required to save a specific human
            resolution. Review source readiness to establish the accountable
            clarification.
          </p>
        </article>
      ))}
    </section>
  );
}
