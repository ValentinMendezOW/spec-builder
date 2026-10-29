import { describe, expect, it } from "vitest";
import {
  exportItems,
  localizedExportCatalogue,
  matchingExports,
  normalizeInterfaceSearch,
} from "@/lib/ux/export-catalogue";
import { operationMessage } from "@/lib/ux/operation-message";

describe("localized display fields and search", () => {
  it("uses the same translated export title, description and category for rendering and search", () => {
    const before = structuredClone(exportItems);
    const spanish = localizedExportCatalogue("es");
    const annex = spanish.find(
      (item) => item.kind === "technical-annex-markdown",
    )!;
    expect(annex).toMatchObject({
      title: "Anexo de requisitos técnicos",
      group: "TÉCNICO",
    });
    expect(annex.description).toMatch(/^Sistemas, integraciones, controles/);
    for (const query of [
      "Anexo",
      "TECNICOS",
      "tecnico",
      "criterios de aceptación",
      "citas exactas",
    ]) {
      expect(matchingExports("es", query), query).toContainEqual(annex);
    }
    expect(matchingExports("es", "Technical requirements annex")).toEqual([]);
    expect(matchingExports("en", "Technical")).toContainEqual(
      expect.objectContaining({
        kind: "technical-annex-markdown",
        title: "Technical requirements annex",
        group: "TECHNICAL",
      }),
    );
    expect(matchingExports("en", "Anexo")).toEqual([]);
    expect(exportItems).toEqual(before);
    expect(localizedExportCatalogue("en").map((item) => item.kind)).toEqual(
      spanish.map((item) => item.kind),
    );
  });
  it("normalizes diacritics, case and whitespace without changing displayed text", () => {
    expect(normalizeInterfaceSearch("  TÉCNICO  ")).toBe("tecnico");
    expect(
      localizedExportCatalogue("es").some((item) => item.group === "TÉCNICO"),
    ).toBe(true);
  });
  it("derives active authored errors from the current locale and labels unknown diagnostics verbatim", () => {
    const key = "The source could not be added.";
    expect(operationMessage("en", key)).toEqual({
      summary: key,
      original: null,
    });
    expect(operationMessage("es", key)).toEqual({
      summary: "No se pudo añadir la fuente.",
      original: null,
    });
    expect(operationMessage("en", key)).toEqual({
      summary: key,
      original: null,
    });
    const original = "Provider SPEC-42 rejected an opaque payload at v3.5.";
    expect(operationMessage("es", original)).toEqual({
      summary:
        "No se pudo completar la operación. Revisa los detalles originales a continuación.",
      original,
    });
    expect(operationMessage("en", original).original).toBe(original);
    expect(
      operationMessage(
        "es",
        "Request validation failed. sourceId: Invalid UUID",
      ),
    ).toEqual({
      summary: "La solicitud no supera la validación.",
      original: "sourceId: Invalid UUID",
    });
  });
});
