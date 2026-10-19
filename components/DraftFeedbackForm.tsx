"use client";

import { useInterfaceText } from "@/components/InterfaceLanguage";

import { useState } from "react";

import type { CanonicalProject } from "@/lib/schemas";

type Feedback = CanonicalProject["draftFeedback"][number];

export function DraftFeedbackForm({
  versionId,
  sectionId,
  actorDisplayName,
  feedback,
  disabled,
  onSave,
}: {
  versionId: string;
  sectionId: string | null;
  actorDisplayName: string;
  feedback: Feedback[];
  disabled: boolean;
  onSave: (input: Record<string, unknown>) => Promise<boolean>;
}) {
  const ui = useInterfaceText();
  const [comment, setComment] = useState("");
  const [rating, setRating] = useState<Feedback["rating"] | null>(null);
  const [saved, setSaved] = useState(false);
  const entries = feedback.filter(
    (entry) => entry.versionId === versionId && entry.sectionId === sectionId,
  );

  async function submit() {
    if (!rating) return;
    if (
      await onSave({ versionId, sectionId, rating, comment, actorDisplayName })
    ) {
      setSaved(true);
      setComment("");
    }
  }

  return (
    <details
      className="draft-feedback"
      data-testid={
        sectionId ? `section-feedback-${sectionId}` : "draft-feedback"
      }
    >
      <summary>
        {sectionId
          ? ui("Give feedback on this section")
          : ui("Give feedback on this draft")}
        {entries.length ? ui(` · ${entries.length} recorded`) : ""}
      </summary>
      <div className="draft-feedback__body">
        <div
          className="draft-feedback__ratings"
          role="group"
          aria-label={ui("Draft usefulness")}
        >
          <button
            className="button"
            type="button"
            aria-pressed={rating === "Helpful"}
            disabled={disabled}
            onClick={() => {
              setRating("Helpful");
              setSaved(false);
            }}
          >
            {ui(" 👍 Helpful ")}
          </button>
          <button
            className="button"
            type="button"
            aria-pressed={rating === "Needs improvement"}
            disabled={disabled}
            onClick={() => {
              setRating("Needs improvement");
              setSaved(false);
            }}
          >
            {ui(" 👎 Needs improvement ")}
          </button>
        </div>
        <label>
          {ui(" What would improve this draft? (optional) ")}
          <textarea
            rows={2}
            value={comment}
            maxLength={2000}
            disabled={disabled}
            onChange={(event) => {
              setComment(event.target.value);
              setSaved(false);
            }}
          />
        </label>
        <button
          className="button button--primary"
          type="button"
          disabled={!rating || disabled}
          onClick={() => void submit()}
        >
          {ui(" Save feedback ")}
        </button>
        {saved ? (
          <p role="status">
            {ui(
              " Feedback saved for this version. Review and approval remain separate decisions. ",
            )}
          </p>
        ) : null}
        {entries.length ? (
          <ul className="feedback-history">
            {entries.map((entry) => (
              <li key={entry.feedbackId}>
                <strong>
                  {entry.actorDisplayName} · {entry.rating}
                </strong>
                {entry.comment ? <p>{entry.comment}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
