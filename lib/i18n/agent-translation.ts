import type { TranslationLanguage } from "@/lib/schemas/display-translation";
export function translationCopy(language: TranslationLanguage) {
  return language === "es"
    ? {
        translate: "Traducir al español",
        translating: "Traduciendo…",
        translated: "Traducción por IA",
        translatedDemo: "Traducción de demostración",
        original: "Original",
        showTranslation: "Ver traducción",
        showOriginal: "Ver original",
        note: "Solo para lectura. Se conserva el original y no cambia ninguna decisión.",
        error: "No se pudo traducir. Se conserva el texto original.",
        unavailable:
          "Este texto no tiene una traducción en el modo sin conexión. El original se conserva.",
        stale: "El texto cambió. Recarga antes de traducir.",
      }
    : {
        translate: "Translate to English",
        translating: "Translating…",
        translated: "AI translation",
        translatedDemo: "Demo translation",
        original: "Original",
        showTranslation: "Show translation",
        showOriginal: "Show original",
        note: "For reading only. The original and all decisions remain unchanged.",
        error: "Translation failed. The original text is preserved.",
        unavailable:
          "An offline translation is not available for this text. The original is preserved.",
        stale: "The text changed. Reload before translating.",
      };
}
