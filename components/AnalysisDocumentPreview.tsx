"use client";

import { useEffect, useMemo, useState } from "react";
import type { AnalysisDocument } from "@/lib/exports/analysis-document";
import { AnalysisPreviewSchema } from "@/lib/exports/analysis-preview-contract";
import type { UiLanguage } from "@/lib/ux/language";

/** Read the same deterministic content as DOCX/PDF without granting export approval. */
export function AnalysisDocumentPreview({
  projectId,
  language,
}: {
  projectId: string;
  language: UiLanguage;
}) {
  const [document, setDocument] = useState<AnalysisDocument | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(
          `/api/projects/${encodeURIComponent(projectId)}/analysis-preview`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Analysis preview unavailable");
        const body = await response.json();
        const preview = AnalysisPreviewSchema.parse(body.data);
        if (!controller.signal.aborted) setDocument(preview);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [projectId, attempt]);
  const t = (en: string, es: string) => (language === "es" ? es : en);
  if (!document)
    return (
      <section className="analysis-preview card" aria-busy={!failed}>
        <p role={failed ? "alert" : "status"}>
          {failed
            ? t(
                "The analysis preview could not be loaded. Try again.",
                "No se pudo cargar la vista previa del análisis. Inténtalo de nuevo.",
              )
            : t(
                "Loading the analysis preview…",
                "Cargando la vista previa del análisis…",
              )}
        </p>
        {failed ? (
          <button
            className="button button--secondary"
            type="button"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            {t("Try again", "Reintentar")}
          </button>
        ) : null}
      </section>
    );
  return <AnalysisContent document={document} language={language} />;
}

function AnalysisContent({
  document,
  language,
}: {
  document: AnalysisDocument;
  language: UiLanguage;
}) {
  const [selected, setSelected] = useState(0);
  const t = (en: string, es: string) => (language === "es" ? es : en);
  const sections = useMemo(() => {
    const result: Array<{ title: string; blocks: typeof document.blocks }> = [];
    for (const block of document.blocks) {
      if (block.kind === "title" || block.kind === "heading") {
        result.push({ title: block.text, blocks: [] });
      } else {
        result.at(-1)?.blocks.push(block);
      }
    }
    return result;
  }, [document]);
  const current = sections[selected] ?? sections[0];
  return (
    <details
      className="analysis-preview card"
      data-testid="analysis-preview"
      open
    >
      <summary>
        {t(
          "Preview the Analysis Document",
          "Vista previa del Documento de Análisis",
        )}
      </summary>
      <p className="analysis-preview__notice">
        {t(
          "This is the content used by the DOCX and PDF downloads. The preview does not approve the document. Downloads require approval of this exact version.",
          "Este es el contenido de las descargas DOCX y PDF. La vista previa no aprueba el documento. Las descargas requieren la aprobación de esta versión exacta.",
        )}{" "}
        {t("Document language", "Idioma documental")}:{" "}
        {document.language === "Spanish"
          ? t("Spanish", "Español")
          : t("English", "Inglés")}
        {" / "}v{document.version}
      </p>
      <div className="analysis-preview__layout">
        <nav
          aria-label={t(
            "Analysis document sections",
            "Secciones del documento de análisis",
          )}
        >
          {sections.map((section, index) => (
            <button
              key={index}
              type="button"
              aria-current={selected === index ? "true" : undefined}
              onClick={() => setSelected(index)}
            >
              {section.title}
            </button>
          ))}
        </nav>
        <article
          key={selected}
          tabIndex={0}
          aria-label={t(
            "Analysis document content",
            "Contenido del documento de análisis",
          )}
          lang={document.language === "Spanish" ? "es" : "en"}
        >
          <h2>{current?.title}</h2>
          {current?.blocks.map((block, index) =>
            block.kind === "subheading" ? (
              <h3 key={index}>{block.text}</h3>
            ) : block.kind === "quote" ? (
              <blockquote key={index}>{block.text}</blockquote>
            ) : block.kind === "record" && block.rows ? (
              <table key={index}>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      <th scope="row">{row.label}</th>
                      <td>{row.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p key={index}>{block.text}</p>
            ),
          )}
        </article>
      </div>
    </details>
  );
}
