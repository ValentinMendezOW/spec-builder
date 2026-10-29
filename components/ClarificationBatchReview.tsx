"use client";
import { OperationMessage } from "@/components/OperationMessage";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { AgentTranslation } from "@/components/AgentTranslation";
import {
  useInterfaceLanguage,
  useInterfaceText,
} from "@/components/InterfaceLanguage";
import type {
  ClarificationBatchApply,
  ClarificationBatchSuggestionResult,
} from "@/lib/schemas";
import { MAX_CLARIFICATION_BATCH } from "@/lib/schemas/clarification-batch";
import { tr } from "@/lib/ux/language";

interface Question {
  id: string;
  title: string;
  status: string;
}
type Answer = ClarificationBatchApply["answers"][number];
type Draft = Omit<Answer, "confirmed"> & { confirmed: boolean };

/** A proposal is never an answer: each ordinary row needs an explicit human check. */
export function ClarificationBatchReview({
  projectId,
  questions,
  disabled,
  onSuggest,
  onSave,
  onSpecificResolution,
}: {
  projectId: string;
  questions: Question[];
  disabled: boolean;
  onSuggest: (
    questionIds: string[],
  ) => Promise<ClarificationBatchSuggestionResult>;
  onSave: (input: ClarificationBatchApply) => Promise<boolean>;
  onSpecificResolution: (questionId: string) => void;
}) {
  const { language } = useInterfaceLanguage();
  const ui = useInterfaceText();
  const t = (en: string, es: string) => tr(language, en, es);
  const [preview, setPreview] =
    useState<ClarificationBatchSuggestionResult | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draftLanguage, setDraftLanguage] = useState(language);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [batchPage, setBatchPage] = useState(0);
  const pending = questions.filter(
    (question) => question.status === "Open" || question.status === "Deferred",
  );
  const confirmed = drafts.filter(
    (draft) => draft.confirmed && draft.response.trim().length >= 10,
  );
  const pageCount = Math.max(
    1,
    Math.ceil(pending.length / MAX_CLARIFICATION_BATCH),
  );
  const page = Math.min(batchPage, pageCount - 1);
  const blocked = disabled || preparing || saving;
  if (!pending.length && !preview) return null;

  async function suggest() {
    setPreparing(true);
    setError(null);
    try {
      const next = await onSuggest(
        pending
          .slice(
            page * MAX_CLARIFICATION_BATCH,
            (page + 1) * MAX_CLARIFICATION_BATCH,
          )
          .map((question) => question.id),
      );
      setPreview(next);
      setDraftLanguage(language);
      setDrafts(
        next.suggestions
          .filter((row) => !row.requiresSpecificResolution)
          .map((row) => ({
            questionId: row.questionId,
            response: row.suggestion,
            disposition: "Continue with assumption",
            confirmed: false,
          })),
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The AI agent could not draft an answer.",
      );
    } finally {
      setPreparing(false);
    }
  }
  function edit(questionId: string, update: Partial<Draft>) {
    setDrafts((previous) =>
      previous.map((draft) =>
        draft.questionId === questionId ? { ...draft, ...update } : draft,
      ),
    );
  }
  async function save() {
    if (!preview || !confirmed.length || blocked) return;
    setSaving(true);
    setError(null);
    if (
      await onSave({
        inputFingerprint: preview.inputFingerprint,
        answers: confirmed.map((draft) => ({
          ...draft,
          response: draft.response.trim(),
          confirmed: true,
        })),
      })
    ) {
      setPreview(null);
      setDrafts([]);
    }
    setSaving(false);
  }
  return (
    <section
      className="card clarification-batch"
      data-testid="clarification-batch"
    >
      <header>
        <div>
          <h2>
            {t("Draft answers together", "Preparar respuestas en conjunto")}
          </h2>
          <p>
            {t(
              "Ask AI to draft answers for the pending questions in one request. Review and edit them here, then explicitly confirm each decision to record. Source conflicts still need their accountable owner's resolution.",
              "Pide al agente un borrador de las respuestas pendientes en una sola solicitud. Revísalas y edítalas aquí y confirma cada decisión antes de registrarla. Las contradicciones necesitan la resolución de su responsable.",
            )}
          </p>
        </div>
        <button
          type="button"
          className="button button--secondary"
          data-testid="suggest-gap-batch"
          disabled={blocked || !pending.length}
          onClick={() => void suggest()}
        >
          {preparing
            ? t("Preparing answer drafts…", "Preparando borradores…")
            : preview
              ? t("Refresh AI drafts", "Actualizar borradores con IA")
              : t(
                  "Suggest pending answers with AI",
                  "Sugerir respuestas pendientes con IA",
                )}
        </button>
      </header>
      {pending.length > MAX_CLARIFICATION_BATCH ? (
        <div>
          <p>
            {t(
              `One request covers up to ${MAX_CLARIFICATION_BATCH} questions. Record or discard the current drafts, then choose another group.`,
              `Cada solicitud abarca hasta ${MAX_CLARIFICATION_BATCH} preguntas. Registra o descarta los borradores actuales y elige otro grupo.`,
            )}
          </p>
          <nav
            className="clarification-batch__actions"
            aria-label={t(
              "Pending question groups",
              "Grupos de preguntas pendientes",
            )}
          >
            <button
              type="button"
              className="button button--quiet"
              disabled={blocked || Boolean(preview) || page === 0}
              onClick={() => setBatchPage(page - 1)}
            >
              {t("Previous group", "Grupo anterior")}
            </button>
            <span>
              {t(
                `Group ${page + 1} of ${pageCount}`,
                `Grupo ${page + 1} de ${pageCount}`,
              )}
            </span>
            <button
              type="button"
              className="button button--quiet"
              disabled={blocked || Boolean(preview) || page === pageCount - 1}
              onClick={() => setBatchPage(page + 1)}
            >
              {t("Next group", "Siguiente grupo")}
            </button>
          </nav>
        </div>
      ) : null}
      {preparing ? (
        <p role="status">
          {t(
            "Comparing the pending questions with the recorded source evidence…",
            "Contrastando las preguntas pendientes con la evidencia registrada…",
          )}
        </p>
      ) : null}
      {error ? (
        <p className="start-version-error" role="alert">
          <OperationMessage message={error} />
        </p>
      ) : null}
      {preview ? (
        <>
          <p className="clarification-batch__notice" role="status">
            {t("AI drafts for review", "Borradores de IA para revisión")} /{" "}
            {draftLanguage === "es" ? "ES" : "EN"} / {preview.model}.{" "}
            {t(
              "Nothing is recorded until you confirm rows and save. This does not approve the BRD.",
              "No se registra nada hasta confirmar las filas y guardar. Esto no aprueba el BRD.",
            )}
          </p>
          <ol>
            {preview.suggestions.map((row) => {
              const draft = drafts.find(
                (entry) => entry.questionId === row.questionId,
              );
              const question = questions.find(
                (entry) => entry.id === row.questionId,
              );
              return (
                <li
                  key={row.questionId}
                  className="clarification-batch__row"
                  data-testid={`batch-question-${row.questionId}`}
                >
                  <h3>
                    {question ? (
                      <AgentTranslation
                        projectId={projectId}
                        language={language}
                        locator={{
                          kind: "question",
                          id: question.id,
                          field: "question",
                        }}
                        original={question.title}
                      />
                    ) : (
                      row.questionId
                    )}
                  </h3>
                  <span className="status-chip status-chip--info">
                    <Icon name="info" size={13} />
                    {ui(row.basis)}
                  </span>
                  {draft ? (
                    <>
                      <label>
                        {t(
                          "Review the proposed answer",
                          "Revisar la respuesta propuesta",
                        )}
                        <textarea
                          rows={3}
                          maxLength={4000}
                          disabled={blocked}
                          value={draft.response}
                          onChange={(event) =>
                            edit(row.questionId, {
                              response: event.target.value,
                              confirmed: false,
                            })
                          }
                        />
                      </label>
                      <label>
                        {t(
                          "Record this response as",
                          "Registrar esta respuesta como",
                        )}
                        <select
                          disabled={blocked}
                          value={draft.disposition}
                          onChange={(event) =>
                            edit(row.questionId, {
                              disposition: event.target
                                .value as Draft["disposition"],
                              confirmed: false,
                            })
                          }
                        >
                          <option value="Continue with assumption">
                            {ui("Assumption pending owner confirmation")}
                          </option>
                          <option value="Answered">
                            {ui("Confirmed answer")}
                          </option>
                          <option value="Deferred">{ui("Deferred")}</option>
                          <option value="Not applicable">
                            {ui("Not applicable")}
                          </option>
                        </select>
                      </label>
                      <label className="clarification-batch__confirmation">
                        <input
                          type="checkbox"
                          disabled={
                            blocked || draft.response.trim().length < 10
                          }
                          checked={draft.confirmed}
                          onChange={(event) =>
                            edit(row.questionId, {
                              confirmed: event.target.checked,
                            })
                          }
                        />
                        {t(
                          "I reviewed this answer and disposition and want to record this decision.",
                          "He revisado esta respuesta y su tratamiento y quiero registrar la decisión.",
                        )}
                      </label>
                    </>
                  ) : (
                    <>
                      <p>{row.suggestion}</p>
                      <p>
                        {t(
                          "This question is linked to a blocker. Record the accountable resolution and its evidence in the existing review controls.",
                          "Esta pregunta está vinculada a un bloqueo. Registra la resolución del responsable y su evidencia en los controles de revisión.",
                        )}
                      </p>
                      <button
                        type="button"
                        className="button button--secondary"
                        disabled={blocked}
                        onClick={() => onSpecificResolution(row.questionId)}
                      >
                        {t(
                          "Review the specific blocker",
                          "Revisar el bloqueo específico",
                        )}
                      </button>
                    </>
                  )}
                  <details>
                    <summary>
                      {t(
                        "Why this was suggested and its evidence",
                        "Motivo de la propuesta y su evidencia",
                      )}
                    </summary>
                    <p>{row.rationale}</p>
                    {row.sourceReferences.length ? (
                      row.sourceReferences.map((reference, index) => (
                        <blockquote
                          key={`${reference.documentId}-${reference.chunkId}-${index}`}
                        >
                          <p>{reference.shortEvidenceSnippet}</p>
                          <small>
                            {reference.documentId} / {reference.chunkId}
                          </small>
                        </blockquote>
                      ))
                    ) : (
                      <p>
                        {t(
                          "No supporting source excerpt was recorded. Treat this as a proposed assumption.",
                          "No hay un fragmento de respaldo registrado. Trátalo como un supuesto propuesto.",
                        )}
                      </p>
                    )}
                  </details>
                </li>
              );
            })}
          </ol>
          <div className="clarification-batch__actions">
            <span>
              {t(
                `${confirmed.length} reviewed decisions selected`,
                `${confirmed.length} decisiones revisadas seleccionadas`,
              )}
            </span>
            <button
              type="button"
              className="button button--primary"
              data-testid="save-gap-batch"
              disabled={blocked || !confirmed.length}
              onClick={() => void save()}
            >
              {saving
                ? t("Recording decisions…", "Registrando decisiones…")
                : t(
                    "Record reviewed decisions",
                    "Registrar decisiones revisadas",
                  )}
            </button>
            <button
              type="button"
              className="button button--quiet"
              disabled={blocked}
              onClick={() => {
                setPreview(null);
                setDrafts([]);
                setError(null);
              }}
            >
              {t("Discard drafts", "Descartar borradores")}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
