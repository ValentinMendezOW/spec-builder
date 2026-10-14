"use client";

import { useState } from "react";

import { VoiceInput } from "@/components/VoiceInput";
import {
  ClarificationTargetRoleSchema,
  type CanonicalProject,
} from "@/lib/schemas";

type Stakeholder = CanonicalProject["stakeholderInputs"][number];
type QuestionLink = {
  id: string;
  owner: string;
  title: string;
  status: string;
  stakeholderId?: string | null;
};

function StakeholderEntry({
  stakeholder,
  questions,
  disabled,
  onSave,
  onQuestion,
}: {
  stakeholder: Stakeholder;
  questions: QuestionLink[];
  disabled: boolean;
  onSave: (input: Record<string, unknown>) => Promise<boolean>;
  onQuestion: (id: string) => void;
}) {
  const [response, setResponse] = useState(stakeholder.response);
  const [status, setStatus] = useState<Stakeholder["inputStatus"]>(
    stakeholder.inputStatus,
  );
  const assigned = questions.filter(
    (question) =>
      question.stakeholderId === stakeholder.stakeholderId ||
      (!question.stakeholderId && question.owner === stakeholder.targetRole),
  );
  return (
    <details className="stakeholder-entry">
      <summary>
        <span>
          <strong>{stakeholder.name}</strong> · {stakeholder.targetRole}
        </span>
        <span>{stakeholder.inputStatus}</span>
      </summary>
      <div className="stakeholder-entry__body">
        {assigned.length ? (
          <ul className="stakeholder-questions">
            {assigned.map((question) => (
              <li key={question.id}>
                <button
                  type="button"
                  className="text-button"
                  disabled={
                    question.status !== "Open" && question.status !== "Deferred"
                  }
                  onClick={() => onQuestion(question.id)}
                >
                  {question.title}
                </button>
                <small>{question.status}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            Save this stakeholder and analyze sources to create tailored
            questions.
          </p>
        )}
        <label>
          Contribution status
          <select
            value={status}
            disabled={disabled}
            onChange={(event) =>
              setStatus(event.target.value as Stakeholder["inputStatus"])
            }
          >
            <option>Pending</option>
            <option>Contributed</option>
            <option>Not required</option>
          </select>
        </label>
        <label>
          Stakeholder input
          <textarea
            value={response}
            rows={3}
            maxLength={4000}
            disabled={disabled}
            onChange={(event) => setResponse(event.target.value)}
            placeholder="Business need, scope, constraints, or a decision that the sources must support."
          />
        </label>
        <VoiceInput
          disabled={disabled}
          onConfirm={(transcript) =>
            setResponse((previous) =>
              [previous, transcript].filter(Boolean).join(" ").slice(0, 4000),
            )
          }
        />
        <button
          className="button button--primary"
          type="button"
          disabled={
            disabled || (status !== "Pending" && response.trim().length < 10)
          }
          onClick={() =>
            void onSave({
              stakeholderId: stakeholder.stakeholderId,
              name: stakeholder.name,
              targetRole: stakeholder.targetRole,
              inputStatus: status,
              response,
            })
          }
        >
          Save stakeholder input
        </button>
      </div>
    </details>
  );
}

export function StakeholderChecklist({
  stakeholders,
  questions,
  disabled,
  onSave,
  onQuestion,
  locked = false,
}: {
  stakeholders: Stakeholder[];
  locked?: boolean;
  questions: QuestionLink[];
  disabled: boolean;
  onSave: (input: Record<string, unknown>) => Promise<boolean>;
  onQuestion: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<Stakeholder["targetRole"]>("Product Owner");
  const contributed = stakeholders.filter(
    (stakeholder) => stakeholder.inputStatus === "Contributed",
  ).length;
  const pending = stakeholders.filter(
    (stakeholder) => stakeholder.inputStatus === "Pending",
  ).length;

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      await onSave({
        name,
        targetRole: role,
        inputStatus: "Pending",
        response: "",
      })
    )
      setName("");
  }

  return (
    <section
      className="card stakeholder-checklist"
      aria-label="Stakeholder input checklist"
      data-testid="stakeholder-checklist"
    >
      <div className="panel-heading">
        <div>
          <h2>Stakeholder input</h2>
          <p>
            {contributed} contributed · {pending} awaiting input. Each role
            receives focused discovery questions.
          </p>
        </div>
      </div>
      {locked ? (
        <p>
          Stakeholder contributions are preserved with the generated draft.
          Review their decisions in the intake conversation.
        </p>
      ) : null}
      {stakeholders.map((stakeholder) => (
        <StakeholderEntry
          key={`${stakeholder.stakeholderId}-${stakeholder.updatedAt}`}
          stakeholder={stakeholder}
          questions={questions}
          disabled={disabled}
          onSave={onSave}
          onQuestion={onQuestion}
        />
      ))}
      <details className="stakeholder-add">
        <summary>Add a stakeholder</summary>
        <form
          className="stakeholder-add__form"
          onSubmit={(event) => void add(event)}
        >
          <label>
            Stakeholder name
            <input
              value={name}
              maxLength={200}
              required
              disabled={disabled}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Stakeholder role
            <select
              value={role}
              disabled={disabled}
              onChange={(event) =>
                setRole(event.target.value as Stakeholder["targetRole"])
              }
            >
              {ClarificationTargetRoleSchema.options.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <button
            className="button button--primary"
            type="submit"
            disabled={disabled || !name.trim()}
          >
            Add stakeholder
          </button>
        </form>
      </details>
    </section>
  );
}
