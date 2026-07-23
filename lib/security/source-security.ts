import { createHash } from "node:crypto";
import path from "node:path";
import sanitizeHtmlLibrary from "sanitize-html";

export const DEFAULT_MAX_SOURCE_BYTES = 10 * 1024 * 1024;

export const ALLOWED_SOURCE_TYPES = {
  txt: ["text/plain"],
  py: [
    "text/x-python",
    "text/plain",
    "application/x-python-code",
    "application/octet-stream",
  ],
  md: ["text/markdown", "text/plain"],
  csv: ["text/csv", "application/csv", "text/plain"],
  pdf: ["application/pdf"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
} as const;

export type AllowedSourceExtension = keyof typeof ALLOWED_SOURCE_TYPES;

export type UploadValidationResult =
  | { valid: true; safeFilename: string; extension: AllowedSourceExtension }
  | { valid: false; reason: string };

export function sanitizeFilename(filename: string): string {
  const base = path.basename(filename.replaceAll("\\", "/"));
  const normalized = base
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[.-]+/, "")
    .slice(0, 180);
  return normalized || "source.txt";
}

export function validateUploadMetadata(
  filename: string,
  mimeType: string,
  sizeBytes: number,
  maxBytes = DEFAULT_MAX_SOURCE_BYTES,
): UploadValidationResult {
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0)
    return { valid: false, reason: "Invalid file size." };
  if (sizeBytes > maxBytes)
    return { valid: false, reason: `File exceeds the ${maxBytes}-byte limit.` };
  if (filename.includes("\0"))
    return { valid: false, reason: "Filename contains a null byte." };
  if (
    path.basename(filename.replaceAll("\\", "/")) !==
    filename.replaceAll("\\", "/")
  ) {
    return {
      valid: false,
      reason: "Path components are not allowed in filenames.",
    };
  }
  const safeFilename = sanitizeFilename(filename);
  const extension = safeFilename.split(".").at(-1)?.toLowerCase() as
    | AllowedSourceExtension
    | undefined;
  if (!extension || !(extension in ALLOWED_SOURCE_TYPES)) {
    return { valid: false, reason: "Unsupported source file extension." };
  }
  if (
    !(ALLOWED_SOURCE_TYPES[extension] as readonly string[]).includes(
      mimeType.toLowerCase(),
    )
  ) {
    return {
      valid: false,
      reason: `MIME type ${mimeType || "(empty)"} does not match .${extension}.`,
    };
  }
  return { valid: true, safeFilename, extension };
}

export function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function stableDocumentId(checksum: string): string {
  if (!/^[a-f0-9]{64}$/.test(checksum))
    throw new Error("A lowercase SHA-256 checksum is required.");
  return `src-${checksum.slice(0, 16)}`;
}

export function stableChunkId(
  documentId: string,
  ordinal: number,
  chunkText: string,
): string {
  if (!Number.isInteger(ordinal) || ordinal < 0)
    throw new RangeError("Chunk ordinal must be a non-negative integer.");
  return `${documentId}-chunk-${String(ordinal + 1).padStart(4, "0")}-${sha256(chunkText).slice(0, 8)}`;
}

export function sanitizeRichHtml(value: string): string {
  return sanitizeHtmlLibrary(value, {
    allowedTags: [
      "p",
      "br",
      "strong",
      "em",
      "ul",
      "ol",
      "li",
      "h1",
      "h2",
      "h3",
      "h4",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "code",
      "pre",
      "blockquote",
    ],
    allowedAttributes: {},
    disallowedTagsMode: "discard",
  });
}

export function redactSensitiveValue(value: string): string {
  return value
    .replace(
      /\b(sk-[A-Za-z0-9_-]{8,}|ATATT[A-Za-z0-9_-]{8,})\b/g,
      "[REDACTED_TOKEN]",
    )
    .replace(/\b(Basic|Bearer)\s+[A-Za-z0-9._~+\/-]+=*\b/gi, "$1 [REDACTED]")
    .replace(
      /((?:api[_-]?key|token|password|secret)\s*[:=]\s*)\S+/gi,
      "$1[REDACTED]",
    );
}

export function safeSourceLogMetadata(input: {
  documentId: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
  checksum: string;
}) {
  return {
    documentId: input.documentId,
    filename: sanitizeFilename(input.filename),
    sizeBytes: input.sizeBytes,
    mimeType: input.mimeType,
    checksumPrefix: input.checksum.slice(0, 12),
  };
}
