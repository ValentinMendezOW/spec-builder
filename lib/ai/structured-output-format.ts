import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";

type JsonSchema = Record<string, unknown>;

export class StructuredOutputScopeError extends Error {
  readonly code = "MODEL_INPUT_TOO_LARGE";
}

const schemaMaps = new Set([
  "$defs",
  "definitions",
  "properties",
  "patternProperties",
  "dependentSchemas",
]);
const schemaLists = new Set(["anyOf", "oneOf", "allOf", "prefixItems"]);
const schemaChildren = new Set([
  "items",
  "additionalItems",
  "additionalProperties",
  "unevaluatedItems",
  "unevaluatedProperties",
  "contains",
  "propertyNames",
  "not",
  "if",
  "then",
  "else",
  "contentSchema",
]);
const scalarEnumKeys = new Set([
  "type",
  "enum",
  "const",
  "title",
  "description",
  "default",
  "examples",
  "format",
  "pattern",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
]);

function object(value: unknown): value is JsonSchema {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function pureEnum(value: JsonSchema): boolean {
  return (
    Array.isArray(value.enum) &&
    Object.keys(value).every((key) => scalarEnumKeys.has(key))
  );
}

function signature(value: unknown): string {
  const ordered = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(ordered);
    if (!object(entry)) return entry;
    return Object.fromEntries(
      Object.keys(entry)
        .sort()
        .map((key) => [key, ordered(entry[key])]),
    );
  };
  return JSON.stringify(ordered(value));
}

function definitionRef(name: string): string {
  return `#/$defs/${name.replace(/~/g, "~0").replace(/\//g, "~1")}`;
}

/** Walk schema keywords, never JSON values inside enum/default/examples. */
function mapSchemaChildren(
  schema: JsonSchema,
  visit: (child: unknown) => unknown,
): JsonSchema {
  return Object.fromEntries(
    Object.entries(schema).map(([key, value]) => {
      if (schemaMaps.has(key) && object(value))
        return [
          key,
          Object.fromEntries(
            Object.entries(value).map(([name, child]) => [name, visit(child)]),
          ),
        ];
      if (schemaLists.has(key) && Array.isArray(value))
        return [key, value.map(visit)];
      if (schemaChildren.has(key))
        return [key, Array.isArray(value) ? value.map(visit) : visit(value)];
      return [key, value];
    }),
  );
}

/**
 * Adapt TestPlan's enum-interning pattern without sharing runtime imports.
 * Existing definitions remain addressable; only identical scalar enum nodes
 * share an anchor. No object/union/cardinality constraint is reconstructed.
 */
export function internStructuredOutputEnums(value: JsonSchema): JsonSchema {
  const schema = structuredClone(value);
  if (schema.$defs !== undefined && !object(schema.$defs))
    throw new TypeError("Structured-output definitions must be an object.");
  const originalDefinitions = Object.entries(schema.$defs ?? {});
  const definitions = new Map<string, unknown>(originalDefinitions);
  const reserved = new Set(definitions.keys());
  const interned = new Map<string, string>();
  let nextName = 0;

  const reserveReferences = (node: unknown): unknown => {
    if (!object(node)) return node;
    if (typeof node.$ref === "string") {
      const name = /^#\/\$defs\/([^/]+)/.exec(node.$ref)?.[1];
      if (name) reserved.add(name.replace(/~1/g, "/").replace(/~0/g, "~"));
    }
    return mapSchemaChildren(node, reserveReferences);
  };
  reserveReferences(schema);

  // Use existing enum anchors first, avoiding a definition that refers to itself.
  for (const [name, node] of originalDefinitions)
    if (object(node) && pureEnum(node) && !interned.has(signature(node)))
      interned.set(signature(node), name);

  const walk = (node: unknown, definitionName?: string): unknown => {
    if (!object(node)) return node;
    if (pureEnum(node)) {
      const key = signature(node);
      let name = interned.get(key);
      if (!name) {
        do name = `structured_enum_${nextName++}`;
        while (reserved.has(name));
        reserved.add(name);
        interned.set(key, name);
        definitions.set(name, node);
      }
      return name === definitionName ? node : { $ref: definitionRef(name) };
    }
    return mapSchemaChildren(node, (child) => walk(child));
  };

  // Walk only original definitions. Newly interned scalar nodes have no children
  // to transform and must not be converted into self-referencing aliases.
  const { $defs: _original, ...root } = schema;
  void _original;
  const result = walk(root) as JsonSchema;
  for (const [name, node] of originalDefinitions)
    definitions.set(name, walk(node, name));
  if (definitions.size || schema.$defs !== undefined)
    result.$defs = Object.fromEntries(definitions);

  let enumValues = 0;
  let oversizedStrings = false;
  const count = (node: unknown): unknown => {
    if (!object(node)) return node;
    if (Array.isArray(node.enum)) {
      enumValues += node.enum.length;
      const characters = node.enum.reduce<number>(
        (sum, item) => sum + (typeof item === "string" ? item.length : 0),
        0,
      );
      if (node.enum.length > 250 && characters > 15_000)
        oversizedStrings = true;
    }
    return mapSchemaChildren(node, count);
  };
  count(result);
  if (enumValues > 1_000 || oversizedStrings)
    throw new StructuredOutputScopeError(
      "The selected evidence exceeds the structured-output schema limit. Reduce the selected source scope.",
    );
  return result;
}

/** Preserve the SDK's non-enumerable auto-parser brand and parser function. */
export function structuredOutputFormat<T extends z.ZodType>(
  schema: T,
  name: string,
) {
  const format = zodTextFormat(schema, name);
  format.schema = internStructuredOutputEnums(format.schema);
  return format;
}
