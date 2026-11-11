"use client";
import { OperationMessage } from "@/components/OperationMessage";

import { useInterfaceText } from "@/components/InterfaceLanguage";

import { useState } from "react";

import { VoiceInput } from "@/components/VoiceInput";
import type { CanonicalProject } from "@/lib/schemas";

export interface ClarificationSuggestionView {
  text: string;
  proposalEventId?: string;
  basis: "Source-backed" | "Proposed assumption";
  sourceReferences: CanonicalProject["clarificationQuestions"][number]["sourceReferences"];
}

type Disposition =
  CanonicalProject["clarificationAnswers"][number]["disposition"];

/** Mount one composer per question so text, suggestions, and voice stay with their prompt. */
export function ClarificationComposer({
  question,
  persona,
  sources,
  disabled,
  disabledReason,
  demoPrefill,
  demoSourceReferences = [],
  onSuggest,
  onSend,
}: {
  question: { id: string; owner: string; status: string };
  persona: string;
  sources: Array<{ id: string; name: string }>;
  disabled: boolean;
  disabledReason?: string;
  demoPrefill?: string;
  demoSourceReferences?: ClarificationSuggestionView["sourceReferences"];
  onSuggest: () => Promise<ClarificationSuggestionView>;
  onSend: (
    text: string,
    disposition: Disposition,
    proposalEventId?: string,
  ) => Promise<boolean>;
}) {
  const ui = useInterfaceText();
  const [message, setMessage] = useState(demoPrefill ?? "");
  const [suggestion, setSuggestion] =
    useState<ClarificationSuggestionView | null>(
      demoPrefill
        ? {
            text: demoPrefill,
            basis: "Proposed assumption",
            sourceReferences: demoSourceReferences,
          }
        : null,
    );
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const [disposition, setDisposition] = useState<
    "Answered" | "Continue with assumption" | null
  >("Answered");

  function editMessage(text: string) {
    setMessage(text.slice(0, 4000));
    if (suggestion) setDisposition(null);
  }

  async function suggest() {
    setSuggesting(true);
    setSuggestionError(null);
    try {
      const proposed = await onSuggest();
      setSuggestion(proposed);
      setMessage(proposed.text.slice(0, 4000));
      setDisposition(null);
    } catch (error) {
      setSuggestionError(
        error instanceof Error
          ? error.message
          : "The agent could not draft an answer.",
      );
    } finally {
      setSuggesting(false);
    }
  }

  async function send(
    text = message,
    recordedAs: Disposition | null = disposition,
  ) {
    if (!text.trim() || !recordedAs || disabled || suggesting) return;
    if (await onSend(text.trim(), recordedAs, suggestion?.proposalEventId)) {
      setMessage("");
      setSuggestion(null);
      setSuggestionError(null);
      setDisposition("Answered");
    }
  }

  return (
    <form
      className="agent-chat__composer"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      data-question-id={question.id}
    >
      {demoPrefill ? (
        <p className="ai-draft-note">
          {ui(
            "Demo example. Review this proposed resolution, then Send answer to record your decision.",
          )}
        </p>
      ) : null}
      {disabled && disabledReason ? (
        <p role="status" id="composer-disabled-reason">
          {disabledReason}
        </p>
      ) : null}
      <label className="sr-only" htmlFor="chat-answer">
        {ui(" Reply to the BRD intake agent ")}
      </label>
      <textarea
        id="chat-answer"
        rows={2}
        maxLength={4000}
        value={message}
        disabled={disabled || suggesting}
        data-testid="chat-input"
        placeholder={ui(`Reply as ${persona}…`)}
        onChange={(event) => editMessage(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void send();
          }
        }}
      />
      {suggestion ? (
        <div className="ai-draft-note" role="status">
          <span>
            <strong>{ui("Suggested answer.")}</strong> {ui(suggestion.basis)}
            {ui(
              ". Review or edit the text, choose how to record it, and send your decision. ",
            )}
          </span>
        </div>
      ) : null}
      {suggestion?.sourceReferences.length ? (
        <details className="question-evidence">
          <summary>{ui("Sources behind the suggested answer")}</summary>
          <ul>
            {suggestion.sourceReferences.map((reference, index) => (
              <li key={`${reference.documentId}-${reference.chunkId}-${index}`}>
                <strong>
                  {sources.find((source) => source.id === reference.documentId)
                    ?.name ?? reference.documentId}
                </strong>
                <p>{reference.shortEvidenceSnippet}</p>
                <small>{reference.chunkId}</small>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {suggestionError ? (
        <div className="ai-draft-note ai-draft-note--error" role="alert">
          <OperationMessage message={suggestionError} />
        </div>
      ) : null}
      {suggesting ? (
        <p role="status">
          {ui("Preparing a suggested answer for this question…")}
        </p>
      ) : null}
      <VoiceInput
        disabled={disabled || suggesting}
        onConfirm={(transcript) =>
          editMessage([message, transcript].filter(Boolean).join(" "))
        }
      />
      <div className="clarification-disposition">
        <label htmlFor="answer-disposition">
          {ui("Record this response as")}
        </label>
        <select
          id="answer-disposition"
          value={disposition ?? ""}
          disabled={disabled || suggesting}
          aria-disabled={disabled || suggesting}
          title={
            disabled
              ? disabledReason
              : suggesting
                ? ui("Preparing suggestion…")
                : undefined
          }
          onChange={(event) =>
            setDisposition(
              event.target.value === "Continue with assumption"
                ? "Continue with assumption"
                : event.target.value === "Answered"
                  ? "Answered"
                  : null,
            )
          }
        >
          <option value="" disabled>
            {ui(" Choose after reviewing the response ")}
          </option>
          <option value="Answered">{ui("Confirmed answer")}</option>
          <option value="Continue with assumption">
            {ui(" Assumption pending owner confirmation ")}
          </option>
        </select>
      </div>
      <div className="agent-chat__composer-actions">
        <button
          className="button button--secondary"
          type="button"
          disabled={disabled || suggesting}
          aria-disabled={disabled || suggesting}
          title={
            disabled
              ? disabledReason
              : suggesting
                ? ui("Preparing suggestion…")
                : undefined
          }
          data-testid="answer-questions-with-ai"
          onClick={() => void suggest()}
        >
          {suggesting
            ? ui("Preparing suggestion…")
            : ui("Suggest answer with AI")}
        </button>
        {question.status !== "Deferred" ? (
          <button
            className="button button--quiet"
            type="button"
            disabled={disabled || suggesting}
            aria-disabled={disabled || suggesting}
            title={
              disabled
                ? disabledReason
                : suggesting
                  ? ui("Preparing suggestion…")
                  : undefined
            }
            onClick={() =>
              void send(
                ui(`Deferred pending confirmation from ${question.owner}.`),
                "Deferred",
              )
            }
          >
            {ui(" Defer ")}
          </button>
        ) : null}
        <button
          className="button button--quiet"
          type="button"
          disabled={disabled || suggesting}
          aria-disabled={disabled || suggesting}
          title={
            disabled
              ? disabledReason
              : suggesting
                ? ui("Preparing suggestion…")
                : undefined
          }
          onClick={() =>
            void send(
              ui("Not applicable to the scope of this BRD."),
              "Not applicable",
            )
          }
        >
          {ui(" Not applicable ")}
        </button>
        <button
          className="button button--primary"
          type="submit"
          disabled={disabled || suggesting || !message.trim() || !disposition}
          aria-disabled={
            disabled || suggesting || !message.trim() || !disposition
          }
          title={
            disabled
              ? disabledReason
              : suggesting
                ? ui("Preparing suggestion…")
                : !message.trim() || !disposition
                  ? ui(
                      "Review the response and choose how to record it before sending.",
                    )
                  : undefined
          }
          data-testid="send-chat-answer"
        >
          {ui(" Send answer ")}
        </button>
      </div>
    </form>
  );
}
