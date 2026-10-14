import { createHash } from "node:crypto";

const FORMAT = "review-source-references-v1" as const;
const REFERENCE_KEYS = [
  "documentId",
  "chunkId",
  "pageNumber",
  "sectionHeading",
  "shortEvidenceSnippet",
  "sourceAuthority",
] as const;

type JsonRecord = Record<string, unknown>;

export type ReviewContextProjection = {
  format: typeof FORMAT;
  originalContextHash: string;
  references: Record<string, JsonRecord>;
  context: unknown;
};

function fail(message: string): never {
  // Error messages deliberately contain no source content or metadata.
  throw new Error(`Review context ${message}.`);
}

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasKeys(value: JsonRecord, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return (
    actual.length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function isReference(value: JsonRecord): boolean {
  // Shape only: even incorrect/unsupported citations must reach the reviewer intact.
  return hasKeys(value, REFERENCE_KEYS);
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function put(target: JsonRecord, key: string, value: unknown): void {
  // Defining a data property also preserves literal __proto__ keys safely.
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/** Accept only JSON data; never invoke getters or silently discard unsupported values. */
function cloneJson(value: unknown, ancestors = new Set<object>()): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) fail("contains a non-JSON number");
    return value;
  }
  if (typeof value !== "object") fail("contains a non-JSON value");
  if (ancestors.has(value)) fail("contains a cycle");
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const keys = Reflect.ownKeys(value);
      if (
        keys.length !== value.length + 1 ||
        keys.some(
          (key) =>
            key !== "length" &&
            (typeof key !== "string" || !/^(0|[1-9]\d*)$/.test(key)),
        )
      )
        fail("contains a non-JSON array");
      return Array.from({ length: value.length }, (_, index) => {
        const descriptor = Object.getOwnPropertyDescriptor(
          value,
          String(index),
        );
        if (!descriptor || !descriptor.enumerable || !("value" in descriptor))
          fail("contains a non-JSON array entry");
        return cloneJson(descriptor.value, ancestors);
      });
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null)
      fail("contains a non-JSON object");
    const result: JsonRecord = {};
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") fail("contains a non-JSON property");
      const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
      if (!descriptor.enumerable || !("value" in descriptor))
        fail("contains a non-JSON property");
      put(result, key, cloneJson(descriptor.value, ancestors));
    }
    return result;
  } finally {
    ancestors.delete(value);
  }
}

function transformJson(
  value: unknown,
  transform: (record: JsonRecord) => unknown | undefined,
): unknown {
  if (Array.isArray(value))
    return value.map((entry) => transformJson(entry, transform));
  if (!isRecord(value)) return value;
  const replacement = transform(value);
  if (replacement !== undefined) return replacement;
  const result: JsonRecord = {};
  for (const [key, child] of Object.entries(value))
    put(result, key, transformJson(child, transform));
  return result;
}

function rejectReservedMarkers(value: unknown): void {
  transformJson(value, (record) => {
    if (Object.hasOwn(record, "referenceAlias"))
      fail("contains a reserved alias marker");
    return undefined;
  });
}

/** Lossless review-only transport projection. It grants no citation or approval authority. */
export function projectReviewContext(
  payload: unknown,
): ReviewContextProjection {
  const original = cloneJson(payload);
  rejectReservedMarkers(original);
  const references: Record<string, JsonRecord> = {};
  const aliases = new Map<string, string>();
  const context = transformJson(original, (record) => {
    if (!isReference(record)) return undefined;
    const serialized = JSON.stringify(record);
    let referenceAlias = aliases.get(serialized);
    if (referenceAlias === undefined) {
      referenceAlias = `r${aliases.size}`;
      aliases.set(serialized, referenceAlias);
      put(references, referenceAlias, record);
    }
    return { referenceAlias };
  });
  const projection: ReviewContextProjection = {
    format: FORMAT,
    originalContextHash: hash(original),
    references,
    context,
  };
  if (
    JSON.stringify(expandReviewContext(projection)) !== JSON.stringify(original)
  )
    fail("failed its lossless round-trip check");
  return projection;
}

/** Strict inverse for private provenance verification; never repairs a modified projection. */
export function expandReviewContext(projection: unknown): unknown {
  const envelope = cloneJson(projection);
  if (
    !isRecord(envelope) ||
    !hasKeys(envelope, [
      "format",
      "originalContextHash",
      "references",
      "context",
    ]) ||
    envelope.format !== FORMAT ||
    typeof envelope.originalContextHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(envelope.originalContextHash) ||
    !isRecord(envelope.references)
  )
    fail("has a malformed projection envelope");
  const references = envelope.references;
  const identities = new Set<string>();
  for (const [index, [alias, reference]] of Object.entries(
    references,
  ).entries()) {
    if (
      alias !== `r${index}` ||
      !isRecord(reference) ||
      !isReference(reference)
    )
      fail("has a malformed reference table");
    rejectReservedMarkers(reference);
    const identity = JSON.stringify(reference);
    if (identities.has(identity)) fail("has a duplicate reference table entry");
    identities.add(identity);
  }
  const used = new Set<string>();
  const expanded = transformJson(envelope.context, (record) => {
    if (Object.hasOwn(record, "referenceAlias")) {
      if (
        !hasKeys(record, ["referenceAlias"]) ||
        typeof record.referenceAlias !== "string" ||
        !Object.hasOwn(references, record.referenceAlias)
      )
        fail("has a malformed or unknown reference alias");
      const alias = record.referenceAlias;
      if (!used.has(alias)) {
        if (alias !== `r${used.size}`)
          fail("has noncanonical reference alias ordering");
        used.add(alias);
      }
      return cloneJson(references[alias]);
    }
    if (isReference(record)) fail("contains an unprojected reference");
    return undefined;
  });
  if (used.size !== Object.keys(references).length)
    fail("has an unreferenced reference table entry");
  if (hash(expanded) !== envelope.originalContextHash)
    fail("does not match its original context hash");
  return expanded;
}
