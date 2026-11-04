"use client";
import { useEffect, useRef, useState } from "react";
import {
  DisplayTranslationSchema,
  type DisplayTranslation,
  type DisplayTranslationLocator,
  type TranslationLanguage,
} from "@/lib/schemas/display-translation";
import { translationCopy } from "@/lib/i18n/agent-translation";
import {
  agentContentLanguage,
  needsAgentTranslation,
  type AgentContentLanguage,
} from "@/lib/ux/agent-content-language";
const cache = new Map<string, DisplayTranslation>();
async function digest(text: string) {
  const buffer = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
/** Display-only AI translation. It never supplies a value to an editing or decision field. */
export function AgentTranslation({
  projectId,
  language,
  contentLanguage,
  targetLanguage = language,
  locator,
  original,
}: {
  projectId: string;
  language: TranslationLanguage;
  contentLanguage?: AgentContentLanguage;
  targetLanguage?: TranslationLanguage;
  locator: DisplayTranslationLocator;
  original: string;
}) {
  const copy = translationCopy(language, targetLanguage);
  const originalLanguage = contentLanguage ?? agentContentLanguage(original);
  const canTranslate = needsAgentTranslation(originalLanguage, targetLanguage);
  const key = JSON.stringify([projectId, locator, targetLanguage, original]);
  const [result, setResult] = useState<{
    key: string;
    value: DisplayTranslation;
  } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; code: string } | null>(
    null,
  );
  const current = useRef(key);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    current.current = key;
    return () => controller.current?.abort();
  }, [key]);
  const translated = result?.key === key ? result.value : cache.get(key);
  const busy = pendingKey === key;
  async function translate() {
    if (!canTranslate || busy) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setError(null);
    setPendingKey(key);
    try {
      const expectedHash = await digest(original);
      if (current.current !== key) return;
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/display-translation`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            locator,
            targetLanguage,
            expectedHash,
          }),
          signal: abort.signal,
        },
      );
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error?.message || "TRANSLATION_FAILED");
      const value = DisplayTranslationSchema.parse(payload.data);
      if (
        value.originalHash !== expectedHash ||
        value.originalText !== original ||
        value.targetLanguage !== targetLanguage
      )
        throw new Error("TRANSLATION_STALE");
      if (current.current !== key) return;
      if (cache.size >= 100) cache.delete(cache.keys().next().value!);
      cache.set(key, value);
      setResult({ key, value });
      setShowOriginal(false);
    } catch (cause) {
      if (!abort.signal.aborted && current.current === key)
        setError({
          key,
          code: cause instanceof Error ? cause.message : "TRANSLATION_FAILED",
        });
    } finally {
      setPendingKey((previous) => (previous === key ? null : previous));
    }
  }
  const message =
    error?.key === key
      ? error.code === "TRANSLATION_DEMO_UNAVAILABLE"
        ? copy.unavailable
        : error.code === "TRANSLATION_STALE"
          ? copy.stale
          : copy.error
      : null;
  return (
    <span
      className="agent-translation"
      data-testid={`agent-translation-${locator.kind}-${locator.id}-${locator.field}`}
      data-content-language={originalLanguage}
      style={{ display: "block" }}
    >
      <span
        lang={
          translated && !showOriginal
            ? translated.targetLanguage
            : originalLanguage === "en" || originalLanguage === "es"
              ? originalLanguage
              : undefined
        }
        style={{ whiteSpace: "pre-wrap" }}
      >
        {translated && !showOriginal ? translated.text : original}
      </span>
      {translated || canTranslate ? (
        <span
          style={{
            display: "flex",
            gap: "0.5rem",
            alignItems: "center",
            flexWrap: "wrap",
            marginTop: "0.35rem",
            fontSize: "0.8rem",
          }}
        >
          <strong>
            {!translated || showOriginal
              ? copy.original
              : translated.mode === "demo"
                ? copy.translatedDemo
                : copy.translated}
          </strong>
          {translated ? (
            <>
              <button
                type="button"
                className="button button--secondary"
                onClick={() => setShowOriginal(!showOriginal)}
              >
                {showOriginal ? copy.showTranslation : copy.showOriginal}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button button--secondary"
              disabled={busy}
              onClick={() => void translate()}
            >
              {busy ? copy.translating : copy.translate}
            </button>
          )}
        </span>
      ) : null}
      {translated && !showOriginal ? (
        <small style={{ display: "block" }}>{copy.note}</small>
      ) : null}
      {message ? (
        <span role="status" style={{ display: "block" }}>
          {message}
        </span>
      ) : null}
    </span>
  );
}
