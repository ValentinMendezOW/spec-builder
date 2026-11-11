import {
  requestActor,
  payloadActor,
  type DecisionActor,
} from "@/lib/api/request-actor";
import { recordProjectDecision } from "@/lib/workflow/decision-trace";
import {
  isRecordedMutation,
  mutationFingerprint,
} from "@/lib/workflow/action-decisions";
import { createHash } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import {
  assertTrustedJsonMutation,
  assertTrustedMutationOrigin,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import {
  publicProject,
  withProjectMutationLock,
} from "@/lib/api/project-service";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
import {
  ingestPastedText,
  ingestUpload,
  SourceIngestionError,
  type IngestedSource,
  type SourceAuthority,
  type SourceType,
} from "@/lib/documents/ingest";
import {
  CanonicalProjectSchema,
  type CanonicalProject,
  type SourceDocument,
} from "@/lib/schemas";
import { transitionWorkflow } from "@/lib/workflow";

type Context = { params: Promise<{ projectId: string }> };

const PasteRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(120).default("Pasted source"),
    content: z.string().trim().min(1).max(1_000_000),
    sourceType: z.string().optional(),
    authority: z.string().optional(),
  })
  .strict();

const sourceTypes = new Set<SourceType>([
  "Business input",
  "Policy",
  "Regulatory guidance",
  "Architecture standard",
  "Source code",
  "Security standard",
  "Data standard",
  "Historical example",
  "Existing Jira item",
  "Workshop note",
  "Other",
]);
const authorities = new Set<SourceAuthority>([
  "Authoritative",
  "Supporting",
  "Historical example only",
  "Unverified",
]);

function sourceType(value: unknown): SourceType {
  const normalized = value === "Workshop notes" ? "Workshop note" : value;
  return typeof normalized === "string" &&
    sourceTypes.has(normalized as SourceType)
    ? (normalized as SourceType)
    : "Other";
}

function authority(value: unknown): SourceAuthority {
  return typeof value === "string" && authorities.has(value as SourceAuthority)
    ? (value as SourceAuthority)
    : "Unverified";
}

function browserMime(file: File): string {
  if (file.type) return file.type;
  return (
    (
      {
        ".txt": "text/plain",
        ".py": "text/x-python",
        ".md": "text/markdown",
        ".csv": "text/csv",
        ".pdf": "application/pdf",
        ".docx":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      } as Record<string, string>
    )[path.extname(file.name).toLowerCase()] ?? "application/octet-stream"
  );
}

function canonicalSource(
  projectId: string,
  source: IngestedSource,
): SourceDocument {
  const extension = path.extname(source.filename).toLowerCase().slice(1);
  const documentId = `src-${createHash("sha256")
    .update(`${projectId}:${source.checksum}`)
    .digest("hex")
    .slice(0, 20)}`;
  return {
    documentId,
    projectId,
    filename: source.filename,
    mimeType: source.mimeType,
    extension:
      extension === "md" ||
      extension === "py" ||
      extension === "pdf" ||
      extension === "docx" ||
      extension === "csv"
        ? extension
        : "txt",
    sizeBytes: source.byteSize,
    checksum: source.checksum,
    preview: source.preview,
    sourceType: source.sourceType,
    authority: source.authority,
    included: source.included,
    extractionStatus:
      source.extractionStatus === "EXTRACTED"
        ? "Extracted"
        : "Needs manual text",
    warnings: source.warning ? [source.warning] : [],
    chunks: source.chunks.map((chunk) => ({
      chunkId: `${documentId}-c${String(chunk.ordinal).padStart(3, "0")}`,
      documentId,
      ordinal: chunk.ordinal,
      text: chunk.text,
      shortPreview: chunk.text.replace(/\s+/g, " ").slice(0, 280),
      pageNumber: chunk.pageNumber,
      sectionHeading: chunk.sectionHeading,
      checksum: source.checksum,
    })),
    createdAt: new Date().toISOString(),
  };
}

async function addSources(
  identifier: string,
  extracted: IngestedSource[],
  id: string,
  actor: DecisionActor,
): Promise<CanonicalProject> {
  const before = await getProject(identifier);
  const fingerprint = mutationFingerprint(
    "source-change",
    extracted.map((source) => ({
      checksum: source.checksum,
      sourceType: source.sourceType,
      authority: source.authority,
    })),
    actor,
  );
  if (isRecordedMutation(before, id, fingerprint)) return before;
  let project = structuredClone(before);
  const currentState = project.workflowRuns.at(-1)?.state;
  if (currentState !== "DRAFT_INTAKE" && currentState !== "SOURCES_INGESTED") {
    throw Object.assign(
      new Error(
        "Sources can only be changed during intake. Start a new workflow run before changing evidence.",
      ),
      { code: "CONFLICT" },
    );
  }
  for (const source of extracted) {
    if (
      !project.sources.some((existing) => existing.checksum === source.checksum)
    ) {
      project.sources.push(canonicalSource(project.metadata.projectId, source));
    }
  }
  const runIndex = project.workflowRuns.length - 1;
  const run = project.workflowRuns[runIndex];
  const timestamp = new Date().toISOString();
  if (run?.state === "DRAFT_INTAKE") {
    const transitioned = transitionWorkflow(run, {
      newState: "SOURCES_INGESTED",
      timestamp,
      actorType: "Human",
      actorId: "demo-business-analyst",
      reason: `Included ${extracted.length} safely extracted source(s).`,
      correlationId: id,
    });
    project.workflowRuns[runIndex] = transitioned.run;
    project.auditEvents.push(transitioned.auditEvent);
  } else if (run) {
    project.auditEvents.push({
      eventId: `audit-source-${crypto.randomUUID()}`,
      projectId: project.metadata.projectId,
      runId: run.runId,
      previousState: null,
      newState: null,
      timestamp,
      actorType: "Human",
      actorId: "demo-business-analyst",
      reason: `Included ${extracted.length} safely extracted source(s).`,
      relatedArtifactVersion: project.prd?.version ?? null,
      modelCallId: null,
      correlationId: id,
      metadata: { sourceCount: extracted.length },
    });
  }
  project.metadata.updatedAt = timestamp;
  const added = project.sources.filter(
    (source) =>
      !before.sources.some((entry) => entry.documentId === source.documentId),
  );
  project = recordProjectDecision(before, project, {
    kind: "source-change",
    summary: "Added source material to the current intake.",
    rationale:
      "Source inclusion requested; source authority and content remain subject to review.",
    correlationId: id,
    actor,
    items: added.map((source) => ({
      kind: "source" as const,
      id: source.documentId,
    })),
    evidence: added.map((source) => ({
      documentId: source.documentId,
      sourceChecksum: source.checksum,
    })),
  });
  project.auditEvents.at(-1)!.metadata.requestFingerprint = fingerprint;
  return persistProjectSnapshot(
    CanonicalProjectSchema.parse(project),
    identifier === "demo" ? "demo" : undefined,
    { before },
  );
}

export async function GET(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    const { projectId } = await context.params;
    return ok((await getProject(projectId)).sources, id);
  } catch (error) {
    return routeError(error, id);
  }
}

export async function POST(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    const { projectId } = await context.params;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      assertTrustedMutationOrigin(request);
    } else {
      assertTrustedJsonMutation(request);
    }
    const extracted: IngestedSource[] = [];
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const type = sourceType(form.get("sourceType"));
      const sourceAuthority = authority(form.get("authority"));
      const files = form
        .getAll("files")
        .filter((entry): entry is File => entry instanceof File);
      if (!files.length)
        throw new SourceIngestionError(
          "At least one source file is required.",
          "EMPTY_SOURCE",
        );
      for (const file of files) {
        const fileSourceType =
          path.extname(file.name).toLowerCase() === ".py"
            ? "Source code"
            : type;
        extracted.push(
          await ingestUpload({
            bytes: new Uint8Array(await file.arrayBuffer()),
            filename: file.name,
            mimeType: browserMime(file),
            sourceType: fileSourceType,
            authority: sourceAuthority,
          }),
        );
      }
    } else {
      const body = PasteRequestSchema.parse(await request.json());
      extracted.push(
        await ingestPastedText(
          body.content,
          body.name,
          sourceType(body.sourceType),
          authority(body.authority),
        ),
      );
    }
    return ok(
      publicProject(
        await withProjectMutationLock(projectId, () =>
          addSources(
            projectId,
            extracted,
            id,
            requestActor(request) ?? payloadActor({}),
          ),
        ),
      ),
      id,
      201,
    );
  } catch (error) {
    return routeError(error, id);
  }
}
