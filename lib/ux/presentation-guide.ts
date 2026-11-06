import type { UiLanguage } from "@/lib/ux/language";

export type PresentationView =
  | "dashboard"
  | "sources"
  | "readiness"
  | "prd-workspace"
  | "quality-review"
  | "exports";

export const presentationStopCount = 6;

/** Manual sidebar navigation selects the matching talking point without running it. */
export function presentationStepForView(view: string, fallback: number) {
  const index = [
    "dashboard",
    "sources",
    "readiness",
    "prd-workspace",
    "quality-review",
    "exports",
  ].indexOf(view);
  return index < 0 ? fallback : index;
}

/** This is a viewing itinerary, never workflow completion or approval state. */
export function presentationStops(language: UiLanguage, artifact: string) {
  const t = (en: string, es: string) => (language === "es" ? es : en);
  return [
    {
      view: "dashboard",
      title: t("The business need", "La necesidad de negocio"),
      note: t(
        "Explain the problem, desired outcome and who must make the decisions. Spec Builder supports early definition and functional requirements evaluation.",
        "Explica el problema, el resultado esperado y quién debe decidir. Spec Builder apoya la definición inicial y la evaluación de requerimientos funcionales.",
      ),
    },
    {
      view: "sources",
      title: t("The supporting evidence", "La evidencia de respaldo"),
      note: t(
        "Open a source and inspect its exact passages. Planned sources and uploaded files are not the same as confirmed requirements.",
        "Abre una fuente y revisa sus fragmentos exactos. Las fuentes previstas y los archivos cargados no equivalen a requerimientos confirmados.",
      ),
    },
    {
      view: "readiness",
      title: t("Decisions and owners", "Decisiones y responsables"),
      note: t(
        "Show one question, its owner and evidence. A prepared draft may still have unresolved decisions; moving through this guide does not answer them.",
        "Muestra una pregunta, su responsable y su evidencia. Un borrador preparado puede conservar decisiones pendientes; avanzar por esta guía no las responde.",
      ),
    },
    {
      view: "prd-workspace",
      title: t(`The editable ${artifact}`, `El ${artifact} editable`),
      note: t(
        "Use the section index, inspect a section score and open its evidence. Edits are real and remain in this project when you leave presentation mode.",
        "Usa el índice de secciones, revisa una puntuación y abre su evidencia. Las ediciones son reales y permanecen en este proyecto al salir del modo presentación.",
      ),
    },
    {
      view: "quality-review",
      title: t("Quality and human review", "Calidad y revisión humana"),
      note: t(
        "Follow one improvement action to its affected content. Explain provisional ratings, formal review and the separate human approval gate.",
        "Sigue una acción de mejora hasta el contenido afectado. Distingue las valoraciones provisionales, la revisión formal y la aprobación humana.",
      ),
    },
    {
      view: "exports",
      title: t("The functional handover", "El traspaso funcional"),
      note: t(
        "Open the Analysis Document preview and select a section: document control, functional use cases or requirements. The preview is available without approval. DOCX and PDF downloads contain this same content and require review and explicit approval of this exact version.",
        "Abre la vista previa del Documento de Análisis y selecciona una sección: control documental, casos de uso funcionales o requerimientos. La vista previa está disponible sin aprobación. Las descargas DOCX y PDF contienen este mismo contenido y requieren revisión y aprobación explícita de esta versión exacta.",
      ),
    },
  ] satisfies Array<{ view: PresentationView; title: string; note: string }>;
}

export function parsePresentationPreference(value: string | null) {
  try {
    const parsed: unknown = JSON.parse(value ?? "null");
    if (
      parsed &&
      typeof parsed === "object" &&
      "enabled" in parsed &&
      "step" in parsed
    ) {
      return {
        enabled: parsed.enabled === true,
        step:
          typeof parsed.step === "number" && Number.isInteger(parsed.step)
            ? Math.max(0, Math.min(presentationStopCount - 1, parsed.step))
            : 0,
      };
    }
  } catch {
    // A damaged browser preference cannot affect the canonical project.
  }
  return { enabled: false, step: 0 };
}
