import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  expandReviewContext,
  projectReviewContext,
} from "@/lib/ai/review-context";

function reference(index = 0) {
  return {
    documentId: `document-${index % 3}`,
    chunkId: `chunk-${index}`,
    pageNumber: index + 1,
    sectionHeading: `Source heading ${index}`,
    shortEvidenceSnippet: `Literal source ${index}:  Spanish ñ, 中文, \n and "quotes". ${"Evidence remains intact. ".repeat(14)}`,
    sourceAuthority: "Approved policy",
  };
}

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function simple() {
  return {
    prd: { sourceReferences: [reference(), reference(), reference(1)] },
    scope: "Human scope",
  };
}

describe("lossless review citation projection", () => {
  it("deduplicates only identical raw JSON and preserves order, duplicates, source text and human context", () => {
    const original = simple();
    const before = JSON.stringify(original);
    const projected = projectReviewContext(original);
    expect(projected).toMatchObject({
      format: "review-source-references-v1",
      originalContextHash: digest(original),
      references: { r0: reference(), r1: reference(1) },
      context: {
        prd: {
          sourceReferences: [
            { referenceAlias: "r0" },
            { referenceAlias: "r0" },
            { referenceAlias: "r1" },
          ],
        },
        scope: "Human scope",
      },
    });
    expect(expandReviewContext(projected)).toEqual(original);
    expect(JSON.stringify(expandReviewContext(projected))).toBe(before);
    expect(JSON.stringify(original)).toBe(before);
    (projected.references.r0! as Record<string, unknown>).shortEvidenceSnippet =
      "Modified projection";
    expect(JSON.stringify(original)).toBe(before);
    expect(() => expandReviewContext(projected)).toThrow(
      "original context hash",
    );
  });

  it("retains all 183 PRD references / 47 unique choices plus references outside the PRD within the unchanged review budget", () => {
    const choices = Array.from({ length: 47 }, (_, index) => reference(index));
    const counts = {
      sections: 22,
      objectives: 3,
      userJourneys: 2,
      requirements: 10,
      dependencies: 9,
      decisions: 4,
    };
    let next = 0;
    const prd = Object.fromEntries(
      Object.entries(counts).map(([kind, count]) => [
        kind,
        Array.from({ length: count }, (_, index) => ({
          id: `${kind}-${index}`,
          prose: `Unmodified ${kind} prose ${index}`,
          sourceReferences: Array.from(
            { length: next < 132 ? 4 : 3 },
            () => choices[next++ % choices.length],
          ),
        })),
      ]),
    );
    // Fifty artifacts above contain 183 instances: 33*4 + 17*3.
    const references = Object.values(prd).flatMap((rows) =>
      rows.flatMap((row) => row.sourceReferences),
    );
    expect(references).toHaveLength(183);
    const payload = {
      project: {
        projectId: "synthetic-review",
        scopeNotes: "Exact human scope",
        outputLanguage: "Spanish",
      },
      sourceCatalogue: [
        {
          documentId: "document-0",
          contentHash: "unchanged-hash",
          extractedText: "Full selected source text. ".repeat(5_800),
          chunks: [{ chunkId: "chunk-0", text: "Complete original chunk" }],
        },
      ],
      clarificationAnswers: [
        { response: "Human response", sourceReferences: [choices[0]] },
      ],
      stakeholderInputs: [
        { response: "Human stakeholder response", inputStatus: "Contributed" },
      ],
      intakeBlockers: [
        {
          status: "Resolved",
          resolutions: [
            {
              response: "Human decision",
              evidence: "Human explanation",
              sourceReferences: [choices[1]],
            },
          ],
        },
      ],
      intakeDraftOverride: { reason: "Explicit human drafting permission" },
      prd,
      deterministicFindings: [
        {
          explanation: "Preserve unsupported citation findings",
          sourceReferences: [choices[2]],
        },
      ],
      configuration: {
        qualityGuide: "Full selected guide",
        criticalGate: true,
        modelInputCharacterLimit: 200_000,
      },
    };
    const before = JSON.stringify(payload);
    const projection = projectReviewContext(payload);
    expect(Object.keys(projection.references)).toHaveLength(47);
    expect(before.length).toBeGreaterThan(200_000);
    expect(JSON.stringify(projection).length).toBeLessThan(200_000);
    expect(expandReviewContext(projection)).toEqual(payload);
    expect(JSON.stringify(expandReviewContext(projection))).toBe(before);
    expect(digest(expandReviewContext(projection))).toBe(digest(payload));
    expect((projection.context as typeof payload).sourceCatalogue).toEqual(
      payload.sourceCatalogue,
    );
    expect((projection.context as typeof payload).configuration).toEqual(
      payload.configuration,
    );
    expect(JSON.stringify(payload)).toBe(before);
  });

  it("preserves unsupported, foreign and malformed citation metadata for review without trimming, validation or repair", () => {
    const invalid = {
      documentId: "foreign-document",
      chunkId: "../foreign-chunk",
      pageNumber: "not a page",
      sectionHeading: null,
      shortEvidenceSnippet: "  Invalid source quote\n  ",
      sourceAuthority: { unsupported: true },
    };
    const payload = {
      citations: [invalid, invalid],
      incomplete: { ...invalid, extra: "Keep exact extra field" },
      missing: { documentId: "document" },
    };
    const projected = projectReviewContext(payload);
    expect(projected.references.r0).toEqual(invalid);
    expect(projected.context).toEqual({
      citations: [{ referenceAlias: "r0" }, { referenceAlias: "r0" }],
      incomplete: payload.incomplete,
      missing: payload.missing,
    });
    expect(JSON.stringify(expandReviewContext(projected))).toBe(
      JSON.stringify(payload),
    );
  });

  it("keeps separate entries for different property order and does not normalize whitespace or Unicode", () => {
    const first = reference();
    const reversed = Object.fromEntries(Object.entries(first).reverse());
    const whitespace = {
      ...first,
      shortEvidenceSnippet: `${first.shortEvidenceSnippet} `,
    };
    const payload = [first, reversed, whitespace, first];
    const projection = projectReviewContext(payload);
    expect(Object.keys(projection.references)).toEqual(["r0", "r1", "r2"]);
    expect(JSON.stringify(projection.references.r1)).toBe(
      JSON.stringify(reversed),
    );
    expect(JSON.stringify(expandReviewContext(projection))).toBe(
      JSON.stringify(payload),
    );
  });

  it.each([
    null,
    "Text",
    0,
    false,
    [],
    { empty: [], sourceCatalogue: { fullText: "No references" } },
  ])("round-trips JSON contexts without references: %j", (value) => {
    const projection = projectReviewContext(value);
    expect(projection.references).toEqual({});
    expect(expandReviewContext(projection)).toEqual(value);
  });

  it("preserves repeated object instances and literal prototype-sensitive keys without prototype pollution", () => {
    const shared = reference();
    const payload = JSON.parse(
      '{"__proto__":{"safe":"literal"},"constructor":{"prototype":{"unmodified":true}}}',
    ) as Record<string, unknown>;
    payload.references = [shared, shared];
    const expanded = expandReviewContext(projectReviewContext(payload));
    expect(JSON.stringify(expanded)).toBe(JSON.stringify(payload));
    expect(Object.getPrototypeOf(expanded)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).safe).toBeUndefined();
  });

  it.each([
    { referenceAlias: "r0" },
    { nested: [{ referenceAlias: "Human source text", extra: true }] },
    {
      references: [
        { ...reference(), sourceAuthority: { referenceAlias: "r0" } },
      ],
    },
  ])("rejects reserved alias-marker collisions before projection", (value) => {
    expect(() => projectReviewContext(value)).toThrow("reserved alias marker");
  });

  it("rejects malformed, unknown, unused and noncanonical aliases without repairing them", () => {
    const original = projectReviewContext(simple());
    const mutations: ((value: typeof original) => void)[] = [
      (value) => {
        value.context = { referenceAlias: "unknown" };
      },
      (value) => {
        value.context = { referenceAlias: null };
      },
      (value) => {
        value.context = { referenceAlias: "r0", extra: true };
      },
      (value) => {
        value.context = { referenceAlias: "__proto__" };
      },
      (value) => {
        value.references.r2 = reference(2);
      },
      (value) => {
        value.references.r1 = structuredClone(value.references.r0!);
      },
      (value) => {
        value.references = {
          r1: value.references.r0!,
          r0: value.references.r1!,
        };
      },
      (value) => {
        value.context = [{ referenceAlias: "r1" }, { referenceAlias: "r0" }];
      },
      (value) => {
        value.references.r0 = { ...reference(), extra: true };
      },
      (value) => {
        value.references.r0 = {
          ...reference(),
          sourceAuthority: { referenceAlias: "r0" },
        };
      },
      (value) => {
        value.context = { rawCitation: reference() };
      },
    ];
    for (const mutation of mutations) {
      const changed = structuredClone(original);
      mutation(changed);
      expect(() => expandReviewContext(changed)).toThrow("Review context");
    }
    expect(expandReviewContext(original)).toEqual(simple());
  });

  it.each([
    { format: "wrong" },
    { originalContextHash: "not-a-hash" },
    { references: [] },
    { extra: true },
  ])("rejects malformed or extended envelopes", (changes) => {
    expect(() =>
      expandReviewContext({ ...projectReviewContext(simple()), ...changes }),
    ).toThrow("projection envelope");
  });

  it("rejects tampered source metadata, arbitrary human context, order and context hash", () => {
    const original = projectReviewContext(simple());
    const alteredRef = structuredClone(original);
    alteredRef.references.r0!.documentId = "foreign-document";
    const alteredContext = structuredClone(original);
    (alteredContext.context as Record<string, unknown>).scope =
      "AI changed human scope";
    const alteredOrder = structuredClone(original);
    alteredOrder.context = {
      scope: "Human scope",
      prd: (alteredOrder.context as Record<string, unknown>).prd,
    };
    const alteredHash = { ...original, originalContextHash: "0".repeat(64) };
    for (const changed of [
      alteredRef,
      alteredContext,
      alteredOrder,
      alteredHash,
    ])
      expect(() => expandReviewContext(changed)).toThrow(
        "original context hash",
      );
  });

  it("rejects cycles, sparse arrays, custom objects and non-JSON values without invoking getters", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    let invoked = false;
    const getter = Object.defineProperty({}, "source", {
      enumerable: true,
      get() {
        invoked = true;
        return "Must not execute";
      },
    });
    const arrayProperty = [1];
    Object.defineProperty(arrayProperty, "extra", {
      value: "Non-JSON",
      enumerable: true,
    });
    for (const value of [
      cycle,
      new Array(1),
      arrayProperty,
      new Date(),
      { value: undefined },
      { value: Infinity },
      { value: Number.NaN },
      { value: BigInt(1) },
      { value: () => 1 },
      { value: Symbol("hidden") },
      getter,
      Object.defineProperty({}, "hidden", { value: 1 }),
    ]) {
      expect(() => projectReviewContext(value)).toThrow("Review context");
      expect(() => expandReviewContext(value)).toThrow("Review context");
    }
    expect(invoked).toBe(false);
  });
});
