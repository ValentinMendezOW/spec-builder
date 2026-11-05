"use client";

import { OperationMessage } from "@/components/OperationMessage";
import { useRef, useState } from "react";
import { useModalFocus } from "@/components/use-modal-focus";
import { useInterfaceLanguage } from "@/components/InterfaceLanguage";
import { tr } from "@/lib/ux/language";

export function HumanFindingDecision({
  finding,
  demo,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  finding: { id: string; title: string; description: string };
  demo: boolean;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (rationale: string) => Promise<boolean>;
}) {
  const { language } = useInterfaceLanguage();
  const t = (en: string, es: string) => tr(language, en, es);
  const [rationale, setRationale] = useState(
    t(
      "I accept this finding with the unresolved decision retained visibly for accountable-owner confirmation. This does not approve the document.",
      "Acepto este hallazgo y conservo la decisión pendiente de forma visible para que la confirme su responsable. Esto no aprueba el documento.",
    ),
  );
  const ref = useRef<HTMLElement>(null);
  useModalFocus(ref, true, busy ? undefined : onCancel);
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-labelledby="human-finding-title"
        data-testid="human-finding-dialog"
      >
        <h2 id="human-finding-title">
          {t("Confirm a human decision", "Confirmar una decisión humana")}
        </h2>
        <p>
          <strong>
            {finding.id} / {finding.title}
          </strong>
        </p>
        <p>{finding.description}</p>
        <p>
          {demo
            ? t(
                "Demo example / Suggested rationale. Review or edit it before confirming.",
                "Ejemplo de demo / Motivo sugerido. Revísalo o edítalo antes de confirmar.",
              )
            : t(
                "Suggested rationale. Review or edit it before confirming.",
                "Motivo sugerido. Revísalo o edítalo antes de confirmar.",
              )}
        </p>
        <label htmlFor="human-finding-rationale">
          {t("Decision rationale", "Motivo de la decisión")}
        </label>
        <textarea
          id="human-finding-rationale"
          value={rationale}
          rows={4}
          maxLength={4000}
          disabled={busy}
          onChange={(event) => setRationale(event.target.value)}
        />
        <p>
          {t(
            "Confirming records this rationale and your acting role in the audit history. Final document approval remains separate.",
            "Al confirmar se registran este motivo y tu rol en el historial de auditoría. La aprobación final del documento se realiza por separado.",
          )}
        </p>
        {error ? (
          <p role="alert" className="text-danger">
            <OperationMessage message={error} />
          </p>
        ) : null}
        <div className="modal-actions">
          <button
            type="button"
            className="button button--secondary"
            disabled={busy}
            aria-disabled={busy}
            onClick={onCancel}
          >
            {t("Cancel", "Cancelar")}
          </button>
          <button
            type="button"
            className="button button--primary"
            data-testid="save-human-finding"
            disabled={busy || rationale.trim().length < 10}
            aria-disabled={busy || rationale.trim().length < 10}
            title={
              rationale.trim().length < 10
                ? t(
                    "Enter a rationale of at least 10 characters.",
                    "Escribe un motivo de al menos 10 caracteres.",
                  )
                : undefined
            }
            onClick={() => void onConfirm(rationale.trim())}
          >
            {t("Confirm this rationale", "Confirmar este motivo")}
          </button>
        </div>
      </section>
    </div>
  );
}
