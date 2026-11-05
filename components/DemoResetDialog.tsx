"use client";

import { OperationMessage } from "@/components/OperationMessage";
import { useRef } from "react";
import { useModalFocus } from "@/components/use-modal-focus";
import { useInterfaceLanguage } from "@/components/InterfaceLanguage";
import { tr } from "@/lib/ux/language";

export function DemoResetDialog({
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useModalFocus(ref, true, busy ? undefined : onCancel);
  const { language } = useInterfaceLanguage();
  const t = (en: string, es: string) => tr(language, en, es);
  return (
    <div className="modal-backdrop">
      <section
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-labelledby="demo-reset-title"
        data-testid="demo-reset-dialog"
      >
        <h2 id="demo-reset-title">
          {t("Reset demonstration", "Restablecer demostración")}
        </h2>
        <p>
          {t(
            "Demo example. This replaces this workspace's changes with the initial Alta Digital PyME source pack. The draft, decisions and approval are cleared. Nothing will be approved automatically.",
            "Ejemplo de demo. Se sustituyen los cambios de este espacio por las fuentes iniciales de Alta Digital PyME. Se eliminan el borrador, las decisiones y la aprobación. No se aprobará nada automáticamente.",
          )}
        </p>
        {busy ? (
          <p role="status">
            {t(
              "Restoring the initial example…",
              "Restableciendo el ejemplo inicial…",
            )}
          </p>
        ) : null}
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
            className="button button--danger"
            disabled={busy}
            aria-disabled={busy}
            onClick={onConfirm}
            data-testid="confirm-demo-reset"
          >
            {t("Reset demonstration", "Restablecer demostración")}
          </button>
        </div>
      </section>
    </div>
  );
}
