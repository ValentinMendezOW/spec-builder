import { describe, expect, it } from "vitest";
import { interfaceText } from "@/lib/ux/interface-copy";
import {
  parsePresentationPreference,
  presentationStepForView,
  presentationStops,
} from "@/lib/ux/presentation-guide";

describe("presentation itinerary", () => {
  it("keeps the visible conflict action grammatically complete in both languages", () => {
    expect(interfaceText("es", "Review 1 unresolved conflict")).toBe(
      "Revisar 1 conflicto pendiente",
    );
    expect(interfaceText("es", "Review 3 unresolved conflicts")).toBe(
      "Revisar 3 conflictos pendientes",
    );
    expect(interfaceText("en", "Review 3 unresolved conflicts")).toBe(
      "Review 3 unresolved conflicts",
    );
  });
  it("follows manual navigation while retaining the stop in a supporting screen", () => {
    expect(presentationStepForView("sources", 4)).toBe(1);
    expect(presentationStepForView("prd-workspace", 0)).toBe(3);
    expect(presentationStepForView("project-setup", 2)).toBe(2);
  });
  it("is viewing-only and uses the same six destinations in either language", () => {
    const en = presentationStops("en", "BRD");
    const es = presentationStops("es", "BRD");
    expect(en.map((stop) => stop.view)).toEqual([
      "dashboard",
      "sources",
      "readiness",
      "prd-workspace",
      "quality-review",
      "exports",
    ]);
    expect(es.map((stop) => stop.view)).toEqual(en.map((stop) => stop.view));
    expect(en[3]!.title).toBe("The editable BRD");
    expect(presentationStops("es", "PRD")[3]!.title).toBe("El PRD editable");
    expect(
      es.every(
        (stop, index) =>
          stop.title !== en[index]!.title && stop.note !== en[index]!.note,
      ),
    ).toBe(true);
    expect(es[5]!.note).toContain("sin aprobación");
  });

  it("bounds stored stops without trusting corrupted browser preferences", () => {
    for (const value of [
      null,
      "invalid",
      "null",
      "[]",
      '{"enabled":true,"step":"3"}',
    ]) {
      expect(parsePresentationPreference(value).step).toBe(0);
    }
    expect(parsePresentationPreference('{"enabled":true,"step":99}')).toEqual({
      enabled: true,
      step: 5,
    });
    expect(parsePresentationPreference('{"enabled":true,"step":-5}')).toEqual({
      enabled: true,
      step: 0,
    });
    expect(parsePresentationPreference('{"enabled":"true","step":3}')).toEqual({
      enabled: false,
      step: 3,
    });
  });
});
