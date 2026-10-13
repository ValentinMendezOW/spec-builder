"use client";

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
        <p className="eyebrow">Continue this project</p>
        <h2 id="start-version-title">Start a new BRD version</h2>
        <p>
          Saved v{version} remains in history with its review and source
          context. Review the next scope and evidence, then collect stakeholder
          decisions before generating another complete draft.
        </p>
        <label className="field">
          Reason for this version
          <textarea
            ref={reasonRef}
            value={reason}
            minLength={10}
            maxLength={2000}
            rows={2}
            required
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
            placeholder="What changed, and why is another version needed?"
          />
        </label>
        <label className="field">
          Scope for the next version
          <textarea
            value={notes}
            maxLength={4000}
            rows={4}
            disabled={busy}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Users, outcomes, in-scope capabilities, exclusions, or source gaps to revisit."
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
          Output language
          <select
            value={language}
            disabled={busy}
            onChange={(event) =>
              setLanguage(
                event.target.value === "Spanish" ? "Spanish" : "English",
              )
            }
          >
            <option>English</option>
            <option>Spanish</option>
          </select>
        </label>
        {error ? (
          <p className="start-version-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="modal-actions">
          <button
            className="button button--secondary"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="button button--primary"
            type="submit"
            disabled={busy || reason.trim().length < 10}
          >
            {busy ? "Starting version…" : "Start new version"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
