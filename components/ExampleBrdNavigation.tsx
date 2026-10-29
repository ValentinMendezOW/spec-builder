"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BbvaLogo } from "@/components/BbvaLogo";
import { setInterfaceLanguage } from "@/components/InterfaceLanguage";
import type { UiLanguage } from "@/lib/ux/language";

export function ExampleBrdNavigation({
  language,
  projectId,
}: {
  language: UiLanguage;
  projectId?: string;
}) {
  const router = useRouter();
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const suffix = projectId ? `&project=${encodeURIComponent(projectId)}` : "";
  return (
    <header className="brd-example-header">
      <div className="bbva-header-brand">
        <BbvaLogo />
        <span className="bbva-header-divider" aria-hidden="true" />
        <strong>Spec Builder</strong>
      </div>
      <div className="brd-example-actions">
        <label className="interface-language-switch">
          <span className="sr-only">
            {language === "es" ? "Idioma" : "Language"}
          </span>
          <select
            aria-label={language === "es" ? "Idioma" : "Language"}
            value={language}
            onChange={(event) => {
              const next = event.target.value === "es" ? "es" : "en";
              setInterfaceLanguage(next);
              router.replace(`/examples/brd?language=${next}${suffix}`);
            }}
          >
            <option value="en">EN</option>
            <option value="es">ES</option>
          </select>
        </label>
        <Link
          className="button button--secondary"
          href={
            projectId
              ? `/?project=${encodeURIComponent(projectId)}&view=dashboard`
              : "/?view=dashboard"
          }
        >
          {language === "es" ? "Volver al proyecto" : "Back to project"}
        </Link>
      </div>
    </header>
  );
}
