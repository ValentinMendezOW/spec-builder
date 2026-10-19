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
  function changeLanguage(next: UiLanguage) {
    sessionLanguage = next;
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      /* Session preference remains usable. */
    }
    window.dispatchEvent(new Event(changeEvent));
  }
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return (
    <LanguageContext.Provider value={{ language, setLanguage: changeLanguage }}>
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

export function InterfaceLanguageSwitch() {
  const { language, setLanguage } = useInterfaceLanguage();
  return (
    <label className="interface-language-switch">
      <span>
        {language === "es" ? "Idioma de la interfaz" : "Interface language"}
      </span>
      <select
        aria-label={
          language === "es" ? "Idioma de la interfaz" : "Interface language"
        }
        value={language}
        onChange={(event) =>
          setLanguage(event.target.value === "es" ? "es" : "en")
        }
        data-testid="interface-language"
      >
        <option value="en">English</option>
        <option value="es">Español</option>
      </select>
    </label>
  );
}
