import { describe, expect, it } from "vitest";
import { interfaceText } from "@/lib/ux/interface-copy";
import {
  SourceTypeSchema,
  RequirementCategorySchema,
  SourceAuthoritySchema,
  ClarificationTargetRoleSchema,
} from "@/lib/schemas";

describe("interface language remains separate from preserved artifacts", () => {
  it("provides one language for all six dashboard workflow stage labels", () => {
    const labels = [
      ["Setup", "Preparación"],
      ["Sources", "Fuentes"],
      ["Agent questions", "Preguntas del agente"],
      ["Human answers", "Respuestas humanas"],
      ["BRD & review", "BRD y revisión"],
      [
        "Requirements owner sign-off",
        "Aprobación de App Owner o Product Owner",
      ],
    ] as const;
    for (const [english, spanish] of labels) {
      expect(interfaceText("en", english)).toBe(english);
      expect(interfaceText("es", english)).toBe(spanish);
    }
  });
  it("translates every canonical type, authority, requirement category and acting role", () => {
    for (const label of [
      ...SourceTypeSchema.options,
      ...RequirementCategorySchema.options,
      ...SourceAuthoritySchema.options,
    ]) {
      expect(interfaceText("en", label)).toBe(label);
      expect(interfaceText("es", label), label).not.toBe(label);
    }
  });
  it("preserves the proper role names including historical role attributions", () => {
    for (const role of ClarificationTargetRoleSchema.options)
      expect(interfaceText("es", role)).toBe(role);
  });
  it.each([
    ["30 human answers needed", "30 respuestas humanas necesarias"],
    ["30 targeted questions remain.", "30 preguntas pendientes."],
    [
      "3 decisions are recorded for the authoring agent.",
      "3 decisiones registradas para el agente de redacción.",
    ],
    [
      "Review the blockers before authorizing a BRD draft",
      "Revisa los bloqueos antes de autorizar un borrador del BRD",
    ],
    ["Run Readiness completed.", "Análisis de fuentes: completado."],
    ["Export completed.", "Preparación de archivos completada."],
    ["Export failed.", "No se pudieron preparar los archivos."],
    [
      "Deferred pending confirmation from Product Owner.",
      "Aplazada hasta la confirmación de Product Owner.",
    ],
    ["BRD document / Version 2.4", "Documento BRD / Versión 2.4"],
  ])(
    "localizes authored dynamic copy %s without changing IDs",
    (english, spanish) => {
      expect(interfaceText("es", english)).toBe(spanish);
      expect(interfaceText("en", english)).toBe(english);
    },
  );
  it("leaves arbitrary evidence, saved answers, project names and identifiers literal", () => {
    const values = [
      "SOURCE-042: expected result is 'Open'.",
      "The user confirmed ten months for the pilot.",
      "Política de riesgo y criterios internos",
      "Business Analyst approved document v0.3",
      "Saved evidence · Original wording",
      "project_demo_á_9",
    ];
    for (const value of values) {
      expect(interfaceText("en", value)).toBe(value);
      expect(interfaceText("es", value)).toBe(value);
    }
  });
});
