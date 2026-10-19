"use client";

import { useInterfaceText } from "@/components/InterfaceLanguage";

import { useState } from "react";

export function RequirementDraftEditor({
  requirementId,
  description,
  disabled,
  onSave,
}: {
  requirementId: string;
  description: string;
  disabled: boolean;
  onSave: (description: string) => Promise<boolean>;
}) {
  const ui = useInterfaceText();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(description);
  async function save() {
    if (!draft.trim() || draft.trim() === description.trim()) return;
    if (await onSave(draft.trim())) setEditing(false);
  }
  return editing ? (
    <div
      className="prd-requirement-editor"
      data-testid={`requirement-editor-${requirementId}`}
    >
      <label htmlFor={`description-${requirementId}`}>
        {ui(" Requirement description ")}
      </label>
      <textarea
        id={`description-${requirementId}`}
        rows={4}
        maxLength={2000}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
      />
      <p>
        {ui(
          " Saving creates a new draft version and requires another quality review and approval. ",
        )}
      </p>
      <div>
        <button
          className="button button--quiet"
          type="button"
          disabled={disabled}
          onClick={() => {
            setDraft(description);
            setEditing(false);
          }}
        >
          {ui(" Cancel ")}
        </button>
        <button
          className="button button--primary"
          type="button"
          disabled={
            disabled || !draft.trim() || draft.trim() === description.trim()
          }
          onClick={() => void save()}
        >
          {ui(" Save requirement ")}
        </button>
      </div>
    </div>
  ) : (
    <button
      className="button button--quiet"
      type="button"
      disabled={disabled}
      data-testid={`edit-requirement-${requirementId}`}
      onClick={() => {
        setDraft(description);
        setEditing(true);
      }}
    >
      {ui(" Edit requirement ")}
    </button>
  );
}
