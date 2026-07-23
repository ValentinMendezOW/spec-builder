import { createHash } from "node:crypto";
import path from "node:path";
import mammoth from "mammoth";
import Papa from "papaparse";
import pdf from "pdf-parse/lib/pdf-parse.js";

export const allowedSourceTypes = {
  ".txt": ["text/plain"],
  ".py": [
    "text/x-python",
    "text/plain",
    "application/x-python-code",
    "application/octet-stream",
  ],
  ".md": ["text/markdown", "text/plain", "application/octet-stream"],
  ".csv": [
    "text/csv",
    "application/csv",
    "text/plain",
    "application/vnd.ms-excel",
  ],
  ".pdf": ["application/pdf"],
  ".docx": [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
} as const;

export type SourceAuthority =
  | "Authoritative"
  | "Supporting"
  | "Historical example only"
  | "Unverified";
export type SourceType =
  | "Business input"
  | "Policy"
  | "Regulatory guidance"
  | "Architecture standard"
  | "Source code"
  | "Security standard"
  | "Data standard"
  | "Historical example"
  | "Existing Jira item"
  | "Workshop note"
  | "Other";

export interface ExtractedChunk {
  chunkId: string;
  documentId: string;
  ordinal: number;
  text: string;
  pageNumber: number | null;
  sectionHeading: string | null;
}

export interface IngestedSource {
  documentId: string;
  filename: string;
  originalFilename: string;
  mimeType: string;
  checksum: string;
  byteSize: number;
  sourceType: SourceType;
  authority: SourceAuthority;
  included: boolean;
  preview: string;
  extractionStatus: "EXTRACTED" | "MANUAL_TEXT_REQUIRED";
  warning: string | null;
  chunks: ExtractedChunk[];
}

export interface UploadInput {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  sourceType?: SourceType;
  authority?: SourceAuthority;
}

export class SourceIngestionError extends Error {
  constructor(
    message: string,
    readonly code:
      | "FILE_TOO_LARGE"
      | "UNSUPPORTED_FILE"
      | "MIME_MISMATCH"
      | "EMPTY_SOURCE"
      | "PARSE_FAILED",
  ) {
    super(message);
    this.name = "SourceIngestionError";
  }
}

export function sanitizeFilename(input: string): string {
  const base = path
    .basename(input.normalize("NFKC"))
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, "-");
  const cleaned = base
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  return cleaned || "source.txt";
}

function configuredMaxBytes(): number {
  const value = Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024);
  return Number.isFinite(value) && value > 0 ? value : 10 * 1024 * 1024;
}

function assertAllowed(
  filename: string,
  mimeType: string,
  size: number,
): keyof typeof allowedSourceTypes {
  if (size > configuredMaxBytes()) {
    throw new SourceIngestionError(
      `File exceeds the ${configuredMaxBytes()} byte limit.`,
      "FILE_TOO_LARGE",
    );
  }
  const extension = path
    .extname(filename)
    .toLowerCase() as keyof typeof allowedSourceTypes;
  const allowedMimes = allowedSourceTypes[extension];
  if (!allowedMimes)
    throw new SourceIngestionError(
      `Unsupported file extension: ${extension || "none"}.`,
      "UNSUPPORTED_FILE",
    );
  if (!(allowedMimes as readonly string[]).includes(mimeType.toLowerCase())) {
    throw new SourceIngestionError(
      `MIME type ${mimeType} does not match ${extension}.`,
      "MIME_MISMATCH",
    );
  }
  return extension;
}

function csvToText(raw: string): string {
  const parsed = Papa.parse<string[]>(raw, { skipEmptyLines: true });
  if (parsed.errors.length)
    throw new SourceIngestionError(
      parsed.errors[0]?.message ?? "CSV parsing failed.",
      "PARSE_FAILED",
    );
  return parsed.data
    .map((row) => row.map((cell) => cell.trim()).join(" | "))
    .join("\n");
}

async function extractText(
  bytes: Uint8Array,
  extension: keyof typeof allowedSourceTypes,
): Promise<string> {
  const buffer = Buffer.from(bytes);
  try {
    if (extension === ".docx")
      return (await mammoth.extractRawText({ buffer })).value;
    if (extension === ".pdf") return (await pdf(buffer)).text;
    const raw = buffer.toString("utf8").replace(/^\uFEFF/, "");
    return extension === ".csv" ? csvToText(raw) : raw;
  } catch (error) {
    if (error instanceof SourceIngestionError) throw error;
    throw new SourceIngestionError(
      error instanceof Error ? error.message : "Document parsing failed.",
      "PARSE_FAILED",
    );
  }
}

function headingAt(text: string, offset: number): string | null {
  const prior = text.slice(0, offset).split(/\r?\n/).reverse();
  const heading = prior.find((line) => /^#{1,6}\s+\S/.test(line.trim()));
  return (
    heading
      ?.replace(/^#{1,6}\s+/, "")
      .trim()
      .slice(0, 160) ?? null
  );
}

export function chunkSource(
  documentId: string,
  text: string,
  size = 1_500,
  overlap = 150,
): ExtractedChunk[] {
  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/[\t ]+\n/g, "\n")
    .trim();
  if (!normalized) return [];
  const chunks: ExtractedChunk[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + size, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf("\n", end);
      if (boundary > start + Math.floor(size * 0.6)) end = boundary;
    }
    const chunkText = normalized.slice(start, end).trim();
    if (chunkText) {
      const ordinal = chunks.length + 1;
      chunks.push({
        chunkId: `${documentId}-c${String(ordinal).padStart(3, "0")}`,
        documentId,
        ordinal,
        text: chunkText,
        pageNumber: null,
        sectionHeading: headingAt(normalized, start),
      });
    }
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

export async function ingestUpload(
  input: UploadInput,
): Promise<IngestedSource> {
  const filename = sanitizeFilename(input.filename);
  const extension = assertAllowed(
    filename,
    input.mimeType,
    input.bytes.byteLength,
  );
  const checksum = createHash("sha256").update(input.bytes).digest("hex");
  const documentId = `src-${checksum.slice(0, 12)}`;
  const text = await extractText(input.bytes, extension);
  const looksScanned = extension === ".pdf" && text.trim().length < 20;
  const chunks = looksScanned ? [] : chunkSource(documentId, text);
  if (!looksScanned && chunks.length === 0)
    throw new SourceIngestionError(
      "The source did not contain extractable text.",
      "EMPTY_SOURCE",
    );
  return {
    documentId,
    filename,
    originalFilename: input.filename.slice(0, 255),
    mimeType: input.mimeType.toLowerCase(),
    checksum,
    byteSize: input.bytes.byteLength,
    sourceType: input.sourceType ?? "Other",
    authority: input.authority ?? "Unverified",
    included: true,
    preview: looksScanned
      ? "No extractable text detected."
      : text.replace(/\s+/g, " ").trim().slice(0, 240),
    extractionStatus: looksScanned ? "MANUAL_TEXT_REQUIRED" : "EXTRACTED",
    warning: looksScanned
      ? "This PDF may be scanned. Paste verified extracted text manually; OCR was not attempted."
      : null,
    chunks,
  };
}

export async function ingestPastedText(
  text: string,
  name = "Pasted source",
  sourceType: SourceType = "Other",
  authority: SourceAuthority = "Unverified",
): Promise<IngestedSource> {
  const bytes = new TextEncoder().encode(text);
  return ingestUpload({
    bytes,
    filename: `${sanitizeFilename(name).replace(/\.txt$/i, "")}.txt`,
    mimeType: "text/plain",
    sourceType,
    authority,
  });
}
