export type UiLanguage = "en" | "es";

/** Interface copy only. Authored inputs and canonical documents keep their language. */
export function tr(
  language: UiLanguage,
  english: string,
  spanish: string,
): string {
  return language === "es" ? spanish : english;
}
