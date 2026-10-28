"use client";

import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { UiLanguage } from "@/lib/ux/language";
import { interfaceText } from "@/lib/ux/interface-copy";

const storageKey = "specbuilder-interface-language";
const changeEvent = "specbuilder-interface-language-change";
let sessionLanguage: UiLanguage | null = null;
function currentLanguage(): UiLanguage {
  if (sessionLanguage) return sessionLanguage;
  try {
    return localStorage.getItem(storageKey) === "es" ? "es" : "en";
  } catch {
    return "en";
  }
}

/** Read the synchronously selected preference when an async operation resumes. */
export function getInterfaceLanguage(): UiLanguage {
  return currentLanguage();
}
function subscribeLanguage(listener: () => void) {
  const storageListener = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) {
      sessionLanguage = null;
      listener();
    }
  };
  window.addEventListener("storage", storageListener);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", storageListener);
    window.removeEventListener(changeEvent, listener);
  };
}
const LanguageContext = createContext<{
  language: UiLanguage;
  setLanguage: (language: UiLanguage) => void;
}>({ language: "en", setLanguage: () => undefined });

/** The demo access screen and the workspace share one interface preference. */
export function setInterfaceLanguage(next: UiLanguage) {
  sessionLanguage = next;
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    /* Session preference remains usable. */
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(changeEvent));
}

export function InterfaceLanguageProvider({
  children,
}: {
  children: ReactNode;
}) {
  const language = useSyncExternalStore(
    subscribeLanguage,
    currentLanguage,
    () => "en" as const,
  );
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return (
    <LanguageContext.Provider
      value={{ language, setLanguage: setInterfaceLanguage }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useInterfaceLanguage() {
  return useContext(LanguageContext);
}

export function useInterfaceText() {
  const { language } = useInterfaceLanguage();
  return (text: string) => interfaceText(language, text);
}

export function InterfaceLanguageSwitch({
  disabled = false,
}: {
  disabled?: boolean;
}) {
  const { language, setLanguage } = useInterfaceLanguage();
  return (
    <label className="interface-language-switch">
      <span className="sr-only">
        {language === "es" ? "Idioma de la interfaz" : "Interface language"}
      </span>
      <select
        aria-label={
          language === "es" ? "Idioma de la interfaz" : "Interface language"
        }
        value={language}
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.value === "es" ? "es" : "en";
          setLanguage(next);
        }}
        data-testid="interface-language"
      >
        <option value="en">EN</option>
        <option value="es">ES</option>
      </select>
    </label>
  );
}
