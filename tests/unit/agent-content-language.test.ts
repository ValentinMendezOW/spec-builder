import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentTranslation } from "@/components/AgentTranslation";
import {
  agentContentLanguage,
  needsAgentTranslation,
} from "@/lib/ux/agent-content-language";

const spanish =
  "Las fuentes del piloto dejan a la confirmación del responsable el inicio del vencimiento de los documentos reutilizables y el límite para eliminar las copias temporales.";
const english =
  "Which sources must the Product Owner confirm before the review?";

describe("agent content language, independently of interface and output preferences", () => {
  it.each([
    [spanish, "es"],
    [english, "en"],
    ["Revisa las fuentes del BRD con App Owner y QA Coach.", "es"],
    ["The App Owner must review the BRD with Product Owner.", "en"],
    [
      'Confirma la decisión de Product Owner sobre "The approved source must remain unchanged".',
      "es",
    ],
    [
      'The Product Owner must review "La decisión de negocio queda pendiente".',
      "en",
    ],
    [
      "El responsable debe confirmar el alcance. The Product Owner must confirm the source.",
      "mixed",
    ],
    ["BRD / API / R01", "unknown"],
    ["App Owner", "unknown"],
    ["José", "unknown"],
    ["", "unknown"],
  ])("classifies only supported prose: %s", (text, expected) => {
    expect(agentContentLanguage(text)).toBe(expected);
  });
  it("keeps mixed and unknown content eligible for explicit translation", () => {
    for (const content of ["mixed", "unknown"] as const) {
      expect(needsAgentTranslation(content, "es")).toBe(true);
      expect(needsAgentTranslation(content, "en")).toBe(true);
    }
  });
  it.each([
    ["es", spanish, false, "Traducir al español"],
    ["en", english, false, "Translate to English"],
    ["es", english, true, "Traducir al español"],
    ["en", spanish, true, "Translate to English"],
  ] as const)(
    "shows translation only for other-language content in %s",
    (language, original, visible, label) => {
      const html = renderToStaticMarkup(
        createElement(AgentTranslation, {
          projectId: "project",
          language,
          original,
          locator: { kind: "question", id: "q", field: "question" },
        }),
      );
      expect(html.includes(label)).toBe(visible);
      expect(html).toContain(original);
      expect(html.includes("<button")).toBe(visible);
    },
  );
  it("uses interface language for controls and a separate explicit translation target", () => {
    const props = {
      projectId: "project",
      original: spanish,
      contentLanguage: "es" as const,
      locator: {
        kind: "question" as const,
        id: "q",
        field: "question" as const,
      },
    };
    expect(
      renderToStaticMarkup(
        createElement(AgentTranslation, {
          ...props,
          language: "es",
          targetLanguage: "en",
        }),
      ),
    ).toContain("Traducir al inglés");
    const html = renderToStaticMarkup(
      createElement(AgentTranslation, {
        ...props,
        language: "en",
        targetLanguage: "es",
      }),
    );
    expect(html).not.toContain("<button");
    expect(html).toContain('lang="es"');
  });
});
