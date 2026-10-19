import type { AcceptanceCriterion } from "@/lib/schemas";

const englishObservableLanguage =
  /\b(?:must|shall|then|verify|returns?|records?)\b/i;
// Unicode boundaries keep accented endings (deberá/deberán) recognizable and
// avoid matching a verb inside an unrelated Spanish word such as "indebidamente".
const spanishObservableLanguage =
  /(?<![\p{L}\p{N}_])(?:debe(?:n|r[áa]n?)?|entonces|verificar|devuelve[n]?|registra[n]?)(?![\p{L}\p{N}_])/iu;

/** The same observable-outcome check drives formal scoring and completeness. */
export function hasObservableAcceptanceCriterion(
  criterion: Pick<AcceptanceCriterion, "statement" | "given" | "when">,
): boolean {
  return (
    criterion.statement.trim().length >= 40 &&
    (Boolean(criterion.given?.trim() && criterion.when?.trim()) ||
      englishObservableLanguage.test(criterion.statement) ||
      spanishObservableLanguage.test(criterion.statement))
  );
}
