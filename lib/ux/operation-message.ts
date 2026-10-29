import { interfaceText } from "@/lib/ux/interface-copy";
import type { UiLanguage } from "@/lib/ux/language";

/** Unknown diagnostics remain inspectable originals, never guessed translations. */
export function operationMessage(language: UiLanguage, message: string) {
  if (message.startsWith("Request validation failed. ")) {
    return {
      summary: interfaceText(language, "Request validation failed."),
      original: message.slice("Request validation failed. ".length),
    };
  }
  const translated = interfaceText(language, message);
  if (interfaceText("es", message) !== message)
    return { summary: translated, original: null };
  return {
    summary: interfaceText(
      language,
      "The operation could not be completed. Review the original details below.",
    ),
    original: message,
  };
}
