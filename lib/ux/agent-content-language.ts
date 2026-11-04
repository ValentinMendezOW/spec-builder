import { demoAgentTranslation } from "@/lib/i18n/agent-translation-demo";
import type { TranslationLanguage } from "@/lib/schemas/display-translation";

export type AgentContentLanguage = TranslationLanguage | "mixed" | "unknown";

const markers = {
  en: new Set(
    "the which what when where who why how this these those that must should shall with from before after does without and for not has have is are was were can needs need confirm confirmed missing source sources review approved requirement requirements evidence decision decisions scope pending".split(
      " ",
    ),
  ),
  es: new Set(
    "el la los las un una unos unas de del que qué cuál cuáles cuándo dónde quién quiénes cómo por para con sin antes después y se su sus debe deben puede pueden requiere requieren fuente fuentes evidencia requisito requisitos revisa revisión confirma confirmar faltan falta está están es son hay esta este estos estas esto aprobado aprobada decisión decisiones alcance pendiente pendientes información".split(
      " ",
    ),
  ),
};

/**
 * A display hint only. Exact authored fixture pairs take precedence; otherwise
 * ambiguous/short or mixed prose keeps the translation option available.
 * Quoted passages and technical identifiers do not decide the surrounding prose's language.
 * No canonical content or source quotation is changed by this classification.
 */
export function agentContentLanguage(original: string): AgentContentLanguage {
  const text = original.trim();
  for (const language of ["en", "es"] as const) {
    if (
      demoAgentTranslation(text, language) === text &&
      demoAgentTranslation(text, language === "en" ? "es" : "en") !== text
    )
      return language;
  }
  const prose = text
    .replace(/“[^”]*”|"[^"]*"|`[^`]*`/gu, " ")
    .replace(/https?:\/\/\S+/gu, " ")
    .normalize("NFC")
    .toLowerCase();
  const words = new Set(prose.match(/\p{L}+/gu) ?? []);
  const scores = {
    en: [...markers.en].filter((word) => words.has(word)).length,
    es: [...markers.es].filter((word) => words.has(word)).length,
  };
  if (scores.en >= 2 && scores.es >= 2) return "mixed";
  if (scores.en >= 2 && scores.es === 0) return "en";
  if (scores.es >= 2 && scores.en === 0) return "es";
  return "unknown";
}

export function needsAgentTranslation(
  content: AgentContentLanguage,
  target: TranslationLanguage,
) {
  return content !== target;
}
