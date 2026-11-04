import type { TranslationLanguage } from "@/lib/schemas/display-translation";
export function translationCopy(
  language: TranslationLanguage,
  targetLanguage = language,
) {
  return language === "es"
    ? {
        translate:
          targetLanguage === "es"
            ? "Traducir al español"
            : "Traducir al inglés",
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
        translate:
          targetLanguage === "en"
            ? "Translate to English"
            : "Translate to Spanish",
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
