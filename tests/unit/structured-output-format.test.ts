import { describe, expect, it } from "vitest";
import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { parseResponse } from "openai/lib/ResponsesParser";
import type { Response } from "openai/resources/responses/responses";
import {
  internStructuredOutputEnums,
  structuredOutputFormat,
  StructuredOutputScopeError,
} from "@/lib/ai/structured-output-format";

type Schema = Record<string, unknown>;

function resolve(root: Schema, value: Schema): Schema {
  if (typeof value.$ref !== "string") return value;
  const parts = value.$ref
    .slice(2)
    .split("/")
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
  const target = parts.reduce<unknown>(
    (current, part) => (current as Schema)[part],
    root,
  ) as Schema;
  return resolve(root, target);
}

function objectSchema<T extends Schema>(properties: T) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

function emittedEnumCount(value: unknown): number {
  if (!value || typeof value !== "object") return 0;
  if (Array.isArray(value))
    return value.reduce((total, child) => total + emittedEnumCount(child), 0);
  const schema = value as Schema;
  return (
    (Array.isArray(schema.enum) ? schema.enum.length : 0) +
    Object.entries(schema).reduce(
      (total, [key, child]) =>
        total + (key === "enum" ? 0 : emittedEnumCount(child)),
      0,
    )
  );
}

describe("shared SDK structured-output formatter", () => {
  it("interns a required repeated leaf enum once while preserving strict object and array constraints", () => {
    const handles = z.enum(["ev-primary", "ev-fallback"]);
    const leaf = z
      .object({
        name: z.string().min(1),
        referenceHandles: z.array(handles).max(12),
      })
      .strict();
    const schema = z
      .object({
        sections: z.array(leaf).min(1),
        requirements: z.array(leaf).min(8).max(12),
        findings: z.array(leaf).max(40),
      })
      .strict();
    const original = zodTextFormat(schema, "leaf_wire").schema;
    const format = structuredOutputFormat(schema, "leaf_wire");
    expect(emittedEnumCount(format.schema)).toBe(2);
    expect(Object.keys(format.schema.$defs as Schema)).toHaveLength(1);
    for (const key of ["sections", "requirements", "findings"]) {
      const before = (original.properties as Schema)[key] as Schema;
      const after = (format.schema.properties as Schema)[key] as Schema;
      expect(after).toMatchObject({
        ...before,
        items: expect.objectContaining({
          additionalProperties: false,
          required: ["name", "referenceHandles"],
          properties: expect.objectContaining({
            referenceHandles: expect.objectContaining({
              maxItems: 12,
              items: expect.objectContaining({ $ref: expect.any(String) }),
            }),
          }),
        }),
      });
    }
    expect(() =>
      format.$parseRaw('{"sections":[],"requirements":[],"findings":[]}'),
    ).toThrow();
  });

  it("retains the SDK parser descriptors and parses actual Responses output with the original Zod contract", () => {
    const enumSchema = z.enum(["ev-allowed", "ev-other"]);
    const schema = z
      .object({
        first: enumSchema,
        second: enumSchema,
        count: z.number().int(),
      })
      .strict();
    const original = zodTextFormat(schema, "parser_wire");
    const format = structuredOutputFormat(schema, "parser_wire");
    for (const key of ["$brand", "$parseRaw"]) {
      const before = Object.getOwnPropertyDescriptor(original, key)!;
      const after = Object.getOwnPropertyDescriptor(format, key)!;
      expect(after).toMatchObject({
        enumerable: before.enumerable,
        writable: before.writable,
        configurable: before.configurable,
      });
    }
    expect(format.$brand).toBe(original.$brand);
    expect(Object.keys(format)).not.toContain("$parseRaw");
    const valid = { first: "ev-allowed", second: "ev-other", count: 2 };
    const response = {
      id: "response-test",
      object: "response",
      created_at: 0,
      model: "test-model",
      status: "completed",
      output: [
        {
          id: "message-test",
          type: "message",
          role: "assistant",
          status: "completed",
          content: [
            {
              type: "output_text",
              text: JSON.stringify(valid),
              annotations: [],
            },
          ],
        },
      ],
    } as unknown as Response;
    expect(
      parseResponse(response, {
        model: "test-model",
        input: "synthetic local parser test",
        text: { format },
      }).output_parsed,
    ).toEqual(valid);
    expect(() =>
      format.$parseRaw(JSON.stringify({ ...valid, first: "ev-foreign" })),
    ).toThrow();
    expect(() =>
      format.$parseRaw(JSON.stringify({ ...valid, count: 2.5 })),
    ).toThrow();
  });

  it("preserves existing references, escaped definition names, recursion and generated-name collisions", () => {
    const oldEnum = { type: "string", enum: ["old-a", "old-b"] };
    const newEnum = { type: "string", enum: ["new-a", "new-b"] };
    const input = {
      ...objectSchema({
        existing: { $ref: "#/$defs/structured_enum_0" },
        escaped: { $ref: "#/$defs/with~1slash~0name" },
        newOne: newEnum,
        newTwo: newEnum,
        recursive: { $ref: "#/$defs/recursive" },
      }),
      $defs: {
        structured_enum_0: oldEnum,
        "with/slash~name": oldEnum,
        recursive: objectSchema({ next: { $ref: "#/$defs/recursive" } }),
      },
    };
    const before = structuredClone(input);
    const result = internStructuredOutputEnums(input);
    const properties = result.properties as Record<string, Schema>;
    expect(resolve(result, properties.existing!)).toEqual(oldEnum);
    expect(resolve(result, properties.escaped!)).toEqual(oldEnum);
    expect(resolve(result, properties.newOne!)).toEqual(newEnum);
    expect(properties.newOne).toEqual(properties.newTwo);
    expect(properties.existing).toEqual(input.properties.existing);
    expect((result.$defs as Schema).recursive).toEqual(input.$defs.recursive);
    expect((result.$defs as Schema).structured_enum_0).toEqual(oldEnum);
    expect(emittedEnumCount(result)).toBe(4);
    expect(input).toEqual(before);
  });

  it("preserves all scalar constraints and does not merge differently constrained enum nodes", () => {
    const first = {
      type: "string",
      enum: ["alpha", "beta"],
      minLength: 4,
      description: "First",
    };
    const different = { ...first, minLength: 5 };
    const result = internStructuredOutputEnums(
      objectSchema({
        first,
        identicalWithOtherKeyOrder: {
          description: "First",
          minLength: 4,
          enum: ["alpha", "beta"],
          type: "string",
        },
        different,
      }),
    );
    const properties = result.properties as Record<string, Schema>;
    expect(properties.first).toEqual(properties.identicalWithOtherKeyOrder);
    expect(properties.first).not.toEqual(properties.different);
    expect(resolve(result, properties.first!)).toEqual(first);
    expect(resolve(result, properties.different!)).toEqual(different);
  });

  it("does not intern composite enum schemas or rewrite enum, default or example data", () => {
    const payload = {
      enum: Array.from({ length: 1_001 }, (_, i) => `data-${i}`),
    };
    const composite = {
      ...objectSchema({ nested: { type: "string", enum: ["a", "b"] } }),
      enum: [{ nested: "a" }],
    };
    const input = objectSchema({
      composite,
      annotated: {
        type: "string",
        enum: ["a", "b"],
        default: payload,
        examples: [payload],
      },
    });
    const result = internStructuredOutputEnums(input);
    const properties = result.properties as Record<string, Schema>;
    expect(properties.composite!.$ref).toBeUndefined();
    expect(properties.composite!.enum).toEqual(composite.enum);
    const annotation = resolve(result, properties.annotated!);
    expect(annotation.default).toEqual(payload);
    expect(annotation.examples).toEqual([payload]);
  });

  it("enforces the GLOBAL enum limit after interning, including non-evidence definitions", () => {
    const evidence = {
      type: "string",
      enum: Array.from({ length: 998 }, (_, i) => `e${i}`),
    };
    const accepted = objectSchema({
      first: evidence,
      second: evidence,
      outcome: { type: "string", enum: ["yes", "no"] },
    });
    expect(emittedEnumCount(internStructuredOutputEnums(accepted))).toBe(1_000);
    const rejected = objectSchema({
      ...(accepted.properties as Schema),
      third: { type: "string", enum: ["unknown"] },
    });
    expect(() => internStructuredOutputEnums(rejected)).toThrow(
      StructuredOutputScopeError,
    );
    try {
      internStructuredOutputEnums(rejected);
    } catch (error) {
      expect(error).toMatchObject({ code: "MODEL_INPUT_TOO_LARGE" });
      expect(String(error)).not.toContain("unknown");
    }
  });

  it("enforces the per-enum character boundary only for enums with more than 250 string choices", () => {
    const values = Array.from({ length: 251 }, (_, i) =>
      String(i).padEnd(59, "x"),
    );
    values[0] += "x".repeat(191); // Exactly 15,000 string characters.
    expect(() =>
      internStructuredOutputEnums(
        objectSchema({ value: { type: "string", enum: values } }),
      ),
    ).not.toThrow();
    expect(() =>
      internStructuredOutputEnums(
        objectSchema({
          value: {
            type: "string",
            enum: [values[0] + "x", ...values.slice(1)],
          },
        }),
      ),
    ).toThrow(StructuredOutputScopeError);
    expect(() =>
      internStructuredOutputEnums(
        objectSchema({
          value: {
            type: "string",
            enum: Array.from({ length: 250 }, (_, i) =>
              String(i).padEnd(61, "x"),
            ),
          },
        }),
      ),
    ).not.toThrow();
  });

  it("is deterministic and formats empty evidence and nested discriminated unions without weakening them", () => {
    const schema = z
      .object({
        emptyEvidence: z.array(z.string()).max(0),
        assessments: z
          .array(
            z.discriminatedUnion("classification", [
              z
                .object({
                  classification: z.literal("Active"),
                  questionIndex: z.number().int().min(0),
                })
                .strict(),
              z
                .object({
                  classification: z.literal("Recorded"),
                  handle: z.enum(["rd-a", "rd-b"]),
                })
                .strict(),
            ]),
          )
          .max(40),
      })
      .strict();
    const first = structuredOutputFormat(schema, "union_wire");
    expect(first.schema).toEqual(
      structuredOutputFormat(schema, "union_wire").schema,
    );
    const properties = first.schema.properties as Record<string, Schema>;
    expect(properties.emptyEvidence).toMatchObject({ maxItems: 0 });
    const items = properties.assessments!.items as Schema;
    expect(items.oneOf).toBeUndefined();
    expect(items.anyOf).toHaveLength(2);
    expect(() =>
      first.$parseRaw('{"emptyEvidence":["forged"],"assessments":[]}'),
    ).toThrow();
  });
});
