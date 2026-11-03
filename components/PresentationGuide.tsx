"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { artifactLabel } from "@/lib/product-scope";
import type { UiLanguage } from "@/lib/ux/language";
import {
  parsePresentationPreference,
  presentationStops,
  type PresentationView,
} from "@/lib/ux/presentation-guide";
import "@/components/presentation-guide.css";

const preferenceKey = "specbuilder-presentation-v1";
const changeEvent = "specbuilder-presentation-change";
let memoryPreference: string | null = null;
function subscribe(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  return () => window.removeEventListener(changeEvent, listener);
}
function snapshot() {
  let saved = memoryPreference;
  try {
    saved = sessionStorage.getItem(preferenceKey) ?? saved;
  } catch {
    // The itinerary still works when browser storage is unavailable.
  }
  const state = parsePresentationPreference(saved);
  if (new URLSearchParams(location.search).get("presentation") === "1")
    state.enabled = true;
  return JSON.stringify(state);
}
const serverSnapshot = () => "";

export function usePresentationGuide() {
  const value = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const state = parsePresentationPreference(value);
  function update(next: { enabled: boolean; step: number }) {
    memoryPreference = JSON.stringify(next);
    try {
      sessionStorage.setItem(preferenceKey, memoryPreference);
    } catch {
      // The in-memory preference remains usable for this page.
    }
    const url = new URL(location.href);
    if (next.enabled) url.searchParams.set("presentation", "1");
    else url.searchParams.delete("presentation");
    history.replaceState(null, "", url);
    window.dispatchEvent(new Event(changeEvent));
  }
  return { ...state, update };
}

export function PresentationGuide({
  language,
  step,
  busy,
  hasDocument,
  onStep,
  onNavigate,
  onExample,
  onExit,
}: {
  language: UiLanguage;
  step: number;
  busy: boolean;
  hasDocument: boolean;
  onStep: (step: number) => void;
  onNavigate: (view: PresentationView | "project-setup") => void;
  onExample: () => void;
  onExit: () => void;
}) {
  const t = (en: string, es: string) => (language === "es" ? es : en);
  const stops = presentationStops(language, artifactLabel);
  const current = stops[step]!;
  function visit(index: number) {
    onStep(index);
    onNavigate(stops[index]!.view);
  }
  return (
    <section className="presentation-guide" data-testid="presentation-guide">
      <details open>
        <summary>
          <span>
            <Icon name="layers" size={16} />
            {t("Presentation mode", "Modo presentación")}
          </span>
          <strong>
            {step + 1} / {stops.length} — {current.title}
          </strong>
        </summary>
        <div className="presentation-guide__body">
          <p>{current.note}</p>
          <nav
            aria-label={t("Presentation stops", "Paradas de la presentación")}
          >
            {stops.map((stop, index) => (
              <button
                key={stop.view}
                type="button"
                aria-current={step === index ? "step" : undefined}
                onClick={() => visit(index)}
                disabled={busy}
                data-testid={`presentation-stop-${index}`}
              >
                <span>{index + 1}</span>
                {stop.title}
              </button>
            ))}
          </nav>
          <div className="presentation-guide__actions">
            <button
              type="button"
              className="button button--secondary"
              onClick={onExample}
              disabled={busy}
              data-testid="presentation-example"
            >
              {t("Open prepared example", "Abrir ejemplo preparado")}
            </button>
            <button
              type="button"
              className="button button--quiet"
              onClick={() => onNavigate("project-setup")}
              disabled={busy}
            >
              {t("Show prefilled setup", "Mostrar configuración prellenada")}
            </button>
            <button
              type="button"
              className="button button--quiet"
              onClick={onExit}
            >
              {t("Full workspace", "Espacio completo")}
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => visit((step + 1) % stops.length)}
              disabled={busy}
              data-testid="presentation-next"
            >
              {step === stops.length - 1
                ? t("Back to the beginning", "Volver al inicio")
                : t("Next stop", "Siguiente parada")}
              <Icon name="arrow-right" size={16} />
            </button>
          </div>
          <p className="presentation-guide__hint">
            {hasDocument
              ? t(
                  "This guide changes only the view. Reviews, decisions and exports keep their normal rules.",
                  "Esta guía solo cambia la vista. Las revisiones, decisiones y exportaciones conservan sus reglas.",
                )
              : t(
                  "For a fast walkthrough, open a separate prepared example with fixed results. Your current project is preserved; no live model call or approval is made.",
                  "Para un recorrido rápido, abre un ejemplo preparado separado, con resultados fijos. Se conserva tu proyecto actual; no se llama al modelo en vivo ni se aprueba nada.",
                )}
          </p>
        </div>
      </details>
    </section>
  );
}
