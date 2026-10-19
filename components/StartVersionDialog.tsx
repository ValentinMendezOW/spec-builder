"use client";

import { useInterfaceText } from "@/components/InterfaceLanguage";

import { useEffect, useRef, useState } from "react";

import { VoiceInput } from "@/components/VoiceInput";
import type { CanonicalProject } from "@/lib/schemas";

export function StartVersionDialog({
  version,
  scopeNotes,
  outputLanguage,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  version: string;
  scopeNotes: string;
  outputLanguage: CanonicalProject["metadata"]["outputLanguage"];
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (input: {
    reason: string;
    scopeNotes: string;
    outputLanguage: CanonicalProject["metadata"]["outputLanguage"];
  }) => Promise<boolean>;
}) {
  const ui = useInterfaceText();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState(scopeNotes);
  const [language, setLanguage] = useState(outputLanguage);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    reasonRef.current?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="modal start-version-dialog"
      aria-labelledby="start-version-title"
      data-testid="start-version-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim().length >= 10 && !busy)
            void onConfirm({
              reason: reason.trim(),
              scopeNotes: notes.trim(),
              outputLanguage: language,
            });
        }}
      >
        <p className="eyebrow">{ui("Continue this project")}</p>
        <h2 id="start-version-title">{ui("Start a new BRD version")}</h2>
        <p>
          {ui(" Saved v")}
          {version}{" "}
          {ui(
            " remains in history with its review and source context. Review the next scope and evidence, then collect stakeholder decisions before generating another complete draft. ",
          )}
        </p>
        <label className="field">
          {ui(" Reason for this version ")}
          <textarea
            ref={reasonRef}
            value={reason}
            minLength={10}
            maxLength={2000}
            rows={2}
            required
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
            placeholder={ui("What changed, and why is another version needed?")}
          />
        </label>
        <label className="field">
          {ui(" Scope for the next version ")}
          <textarea
            value={notes}
            maxLength={4000}
            rows={4}
            disabled={busy}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={ui(
              "Users, outcomes, in-scope capabilities, exclusions, or source gaps to revisit.",
            )}
          />
        </label>
        <VoiceInput
          disabled={busy}
          onConfirm={(transcript) =>
            setNotes((previous) =>
              [previous, transcript]
                .filter(Boolean)
                .join("\n\n")
                .slice(0, 4000),
            )
          }
        />
        <label className="field">
          {ui(" Output language ")}
          <select
            value={language}
            disabled={busy}
            onChange={(event) =>
              setLanguage(
                event.target.value === "Spanish" ? "Spanish" : "English",
              )
            }
          >
            <option value="English">{ui("English")}</option>
            <option value="Spanish">{ui("Spanish")}</option>
          </select>
        </label>
        {error ? (
          <p className="start-version-error" role="alert">
            {ui(error)}
          </p>
        ) : null}
        <div className="modal-actions">
          <button
            className="button button--secondary"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            {ui(" Cancel ")}
          </button>
          <button
            className="button button--primary"
            type="submit"
            disabled={busy || reason.trim().length < 10}
          >
            {busy ? ui("Starting version…") : ui("Start new version")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
