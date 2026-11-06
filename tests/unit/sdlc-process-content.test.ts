import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SdlcProcessMap } from "@/components/sdlc/SdlcProcessMap";
import {
  initialProcessStage,
  processReferences,
  processStages,
  processSupport,
  type ProcessLocale,
  type ProcessProduct,
  type ProcessText,
} from "@/components/sdlc/process-content";

const products: ProcessProduct[] = ["spec-builder", "test-plan-generator"];
const locales: ProcessLocale[] = ["en", "es"];

describe("source-grounded SDLC process context", () => {
  it("keeps the seven bank stages in order, independently of either app's workflow", () => {
    expect(processStages.map((stage) => stage.id)).toEqual([
      "inception",
      "analysis",
      "design",
      "construction",
      "test",
      "delivery",
      "operations",
    ]);
    expect(processStages.map((stage) => stage.title.en)).toEqual([
      "Inception",
      "Analysis",
      "Setup & Design",
      "Construction",
      "Test",
      "Delivery",
      "Operations",
    ]);
    expect(processStages.map((stage) => stage.title.es)).toEqual([
      "Ideación",
      "Evaluación de requerimientos",
      "Diseño",
      "Desarrollo",
      "Pruebas E2E",
      "Delegación a BEx",
      "Gestión de cambios",
    ]);
  });

  it.each([
    {
      product: "spec-builder" as const,
      initial: "analysis",
      scope: [
        "support",
        "primary",
        "context",
        "context",
        "context",
        "context",
        "context",
      ],
    },
    {
      product: "test-plan-generator" as const,
      initial: "design",
      scope: [
        "context",
        "context",
        "primary",
        "support",
        "support",
        "context",
        "context",
      ],
    },
  ])(
    "starts $product at its primary contribution without claiming release authority",
    ({ product, initial, scope }) => {
      expect(initialProcessStage(product)).toBe(initial);
      expect(
        processStages.map((stage) => processSupport(product, stage.id)),
      ).toEqual(scope);
      expect(processSupport(product, "unknown-stage")).toBe("context");
    },
  );

  it("provides both languages and resolvable evidence for every stage", () => {
    const referenceIds = processReferences.map((reference) => reference.id);
    expect(new Set(referenceIds).size).toBe(referenceIds.length);
    const allCopy: ProcessText[] = processReferences.map(
      (reference) => reference.locator,
    );
    for (const stage of processStages) {
      expect(stage.sources.length, `${stage.id} evidence`).toBeGreaterThan(0);
      expect(new Set(stage.sources).size).toBe(stage.sources.length);
      for (const source of stage.sources)
        expect(referenceIds).toContain(source);
      expect(stage.inputs.length, `${stage.id} inputs`).toBeGreaterThan(0);
      expect(stage.outputs.length, `${stage.id} deliverables`).toBeGreaterThan(
        0,
      );
      expect(stage.people.length, `${stage.id} participants`).toBeGreaterThan(
        0,
      );
      allCopy.push(
        stage.title,
        stage.purpose,
        ...stage.inputs,
        ...stage.outputs,
        ...stage.people.map((person) => person.contribution),
        stage.otherTeams,
        stage.humanDecision,
        stage.spec,
        stage.testPlan,
      );
    }
    for (const text of allCopy) {
      for (const locale of locales) expect(text[locale]?.trim()).toBeTruthy();
    }
  });
});

for (const product of products) {
  describe(`${product} process presentation`, () => {
    it.each(locales)(
      "renders %s interface copy and stable BBVA role names without invoking navigation",
      (locale) => {
        const onNavigate = vi.fn();
        const before = structuredClone({
          stages: processStages,
          references: processReferences,
        });
        const html = renderToStaticMarkup(
          createElement(SdlcProcessMap, { product, locale, onNavigate }),
        );
        const selected = initialProcessStage(product);
        const tabs = html.match(/<button\b[^>]*role="tab"[^>]*>/g) ?? [];
        expect(tabs).toHaveLength(7);
        const selectedTabs = tabs.filter((tab) =>
          tab.includes('aria-selected="true"'),
        );
        expect(selectedTabs).toHaveLength(1);
        expect(selectedTabs[0]).toContain(
          `data-testid="sdlc-stage-${selected}"`,
        );
        expect(html).toContain(
          locale === "es"
            ? "Dónde encajan las PoC en el SDLC"
            : "Where the PoCs fit in the SDLC",
        );
        expect(html).not.toContain(
          locale === "es"
            ? "Where the PoCs fit in the SDLC"
            : "Dónde encajan las PoC en el SDLC",
        );
        expect(html).toContain(
          locale === "es" ? "Quién participa" : "Who contributes",
        );
        expect(html).not.toContain(
          locale === "es" ? "Who contributes" : "Quién participa",
        );
        expect(html).toContain(
          locale === "es" ? "Traspaso manual hoy" : "Manual handoff today",
        );
        expect(html).not.toContain(
          locale === "es" ? "Manual handoff today" : "Traspaso manual hoy",
        );
        const roles =
          product === "spec-builder"
            ? [
                "Product Owner",
                "App Owner / Tech Lead",
                "Secondary App Owner",
                "Solutions Architect",
              ]
            : [
                "App Owner / Secondary App Owner",
                "QA Coach",
                "Service Owner",
                "Scrum Master",
              ];
        for (const role of roles) expect(html).toContain(`<dt>${role}</dt>`);
        expect(html).toContain(
          locale === "es"
            ? "No hay sincronización automática"
            : "There is no automatic synchronization",
        );
        expect(html).toContain(
          locale === "es"
            ? "Sala de diseño: contexto de la entrevista"
            : "Sala de diseño: interview context",
        );
        expect(html).toContain("00:55:07–00:59:34");
        expect(html).toContain(
          locale === "es"
            ? "ninguna de las PoC implementa una sala ni está conectada a ella"
            : "neither PoC implements or connects to that workspace",
        );
        expect(html).not.toContain("sdlc-explore-handoff");
        expect(html).not.toContain("The sala de diseño connection");
        expect(onNavigate).not.toHaveBeenCalled();
        expect({
          stages: processStages,
          references: processReferences,
        }).toEqual(before);
      },
    );
  });
}
