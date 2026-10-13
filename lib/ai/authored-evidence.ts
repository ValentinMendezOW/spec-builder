import { createHash } from "node:crypto";
import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import {
  AuthoredArtifactKindSchema,
  AuthoredEvidenceBindingSchema,
  AuthoredEvidenceDocumentSchema,
  type AuthoredEvidenceDocument,
} from "@/lib/schemas/authored-evidence";
import {
  PRDDocumentSchema,
  SourceReferenceSchema,
  type CanonicalProject,
  type SourceReference,
} from "@/lib/schemas/canonical";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";

export type AuthoredEvidenceCatalogue = {
  projectId: string;
  sourceHash: string;
  choices: { handle: string; reference: SourceReference }[];
};

export class AuthoredEvidenceScopeError extends Error {
  readonly code = "MODEL_INPUT_TOO_LARGE";
}

export function evidenceHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function selectedSourceHash(project: CanonicalProject): string {
  return evidenceHash({
    projectId: project.metadata.projectId,
    sources: project.sources.filter(
      (source) => source.included && source.extractionStatus === "Extracted",
    ),
  });
}

/** Every selected chunk is represented in literal passages; none are silently clipped. */
export function buildAuthoredEvidenceCatalogue(
  project: CanonicalProject,
): AuthoredEvidenceCatalogue {
  const references = new Map<string, SourceReference>();
  const add = (reference: SourceReference) => {
    if (!isExactReadinessReference(project, reference))
      throw new Error("The selected evidence is not a literal source passage.");
    const stored = SourceReferenceSchema.parse(reference);
    references.set(evidenceHash(stored), stored);
    if (references.size > 1_000)
      throw new AuthoredEvidenceScopeError(
        "The selected sources exceed the bounded authoring evidence catalogue.",
      );
  };
  for (const source of project.sources) {
    if (!source.included || source.extractionStatus !== "Extracted") continue;
    for (const chunk of source.chunks) {
      for (let offset = 0; offset < chunk.text.length; offset += 250) {
        const passage = chunk.text.slice(offset, offset + 500).trim();
        if (!passage) continue;
        add({
          documentId: source.documentId,
          chunkId: chunk.chunkId,
          pageNumber: chunk.pageNumber,
          sectionHeading: chunk.sectionHeading,
          sourceAuthority: source.authority,
          shortEvidenceSnippet: passage,
        });
      }
    }
  }
  // Existing valid quotations remain selectable during a targeted revision.
  if (project.prd)
    for (const kind of AuthoredArtifactKindSchema.options)
      for (const artifact of project.prd[kind])
        for (const reference of artifact.sourceReferences)
          if (isExactReadinessReference(project, reference)) add(reference);
  return {
    projectId: project.metadata.projectId,
    sourceHash: selectedSourceHash(project),
    choices: [...references.entries()].map(([digest, reference]) => ({
      handle: `ev-${digest.slice(0, 24)}`,
      reference,
    })),
  };
}

function enumValueCount(value: unknown): number {
  if (Array.isArray(value))
    return value.reduce((total, entry) => total + enumValueCount(entry), 0);
  if (!value || typeof value !== "object") return 0;
  return Object.entries(value).reduce(
    (total, [key, entry]) =>
      total +
      (key === "enum" && Array.isArray(entry)
        ? entry.length
        : enumValueCount(entry)),
    0,
  );
}

function hasOversizedEnumStrings(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasOversizedEnumStrings);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, entry]) =>
    key === "enum" && Array.isArray(entry)
      ? entry.length > 250 &&
        entry.reduce((total, item) => total + String(item).length, 0) > 15_000
      : hasOversizedEnumStrings(entry),
  );
}

export function authoredEvidenceSchema(catalogue: AuthoredEvidenceCatalogue) {
  const handles = catalogue.choices.map((choice) => choice.handle);
  if (new Set(handles).size !== handles.length)
    throw new Error("Authoring evidence handles must be unique.");
  const referenceHandles = handles.length
    ? z.array(z.enum(handles as [string, ...string[]])).max(12)
    : z.array(z.string().min(1).max(32)).max(0);
  const schema = AuthoredEvidenceDocumentSchema.extend({
    evidenceBindings: z
      .array(AuthoredEvidenceBindingSchema.extend({ referenceHandles }))
      .max(300),
  });
  assertAuthoredEnumBudget(schema);
  return schema;
}

/** Count the actual provider JSON schema, including all non-evidence enums. */
export function assertAuthoredEnumBudget(schema: z.ZodType): void {
  const providerSchema = zodTextFormat(schema, "authored_evidence").schema;
  if (
    enumValueCount(providerSchema) > 1_000 ||
    hasOversizedEnumStrings(providerSchema)
  )
    throw new AuthoredEvidenceScopeError(
      "The selected evidence exceeds the structured authoring schema limit. Reduce the selected source scope.",
    );
}

export function expandAuthoredEvidence(
  project: CanonicalProject,
  wire: AuthoredEvidenceDocument,
  catalogue: AuthoredEvidenceCatalogue,
) {
  if (
    catalogue.projectId !== project.metadata.projectId ||
    catalogue.sourceHash !== selectedSourceHash(project) ||
    evidenceHash(catalogue) !==
      evidenceHash(buildAuthoredEvidenceCatalogue(project))
  )
    throw new Error(
      "Authoring evidence no longer matches the selected source snapshot.",
    );
  const parsed = authoredEvidenceSchema(catalogue).parse(wire);
  const { evidenceBindings, ...document } = structuredClone(parsed);
  const referencesByHandle = new Map(
    catalogue.choices.map((choice) => [choice.handle, choice.reference]),
  );
  const bound = new Map<string, SourceReference[]>();
  for (const binding of evidenceBindings) {
    const key = `${binding.artifactKind}:${binding.artifactIndex}`;
    if (
      !document[binding.artifactKind][binding.artifactIndex] ||
      bound.has(key) ||
      new Set(binding.referenceHandles).size !== binding.referenceHandles.length
    )
      throw new Error(
        "Authoring evidence bindings must be complete and unique.",
      );
    const references = binding.referenceHandles.map((handle) => {
      const reference = referencesByHandle.get(handle);
      if (!reference || !isExactReadinessReference(project, reference))
        throw new Error("Authoring selected invalid or stale source evidence.");
      return structuredClone(reference);
    });
    bound.set(key, references);
  }
  const groups = Object.fromEntries(
    AuthoredArtifactKindSchema.options.map((kind) => {
      const artifacts = document[kind];
      const ids = artifacts.map(
        (artifact) =>
          Object.entries(artifact).find(([key]) => key.endsWith("Id"))?.[1],
      );
      if (new Set(ids).size !== ids.length)
        throw new Error(
          "Authoring artifact IDs must remain unique within their kind.",
        );
      return [
        kind,
        artifacts.map((artifact, index) => {
          const references = bound.get(`${kind}:${index}`);
          if (!references)
            throw new Error(
              "Every authored artifact requires an explicit evidence binding.",
            );
          return {
            ...artifact,
            sourceReferences: references,
            ...(kind === "requirements" && !references.length
              ? {
                  inference: true,
                  status: "Unresolved",
                  confidenceLabel: "Low",
                  reviewStatus: "Needs review",
                }
              : {}),
          };
        }),
      ];
    }),
  );
  return PRDDocumentSchema.omit({ changeLog: true }).parse({
    ...document,
    ...groups,
    sourceAppendix: [
      ...new Set(
        [...bound.values()].flat().map((reference) => reference.documentId),
      ),
    ],
    approval: null,
  });
}

/** Deterministic fixture adapter for the mock provider; never used by live providers. */
export function authoredFixtureWire(
  document: z.infer<typeof PRDDocumentSchema>,
  catalogue: AuthoredEvidenceCatalogue,
): AuthoredEvidenceDocument {
  const {
    changeLog: _log,
    sourceAppendix: _appendix,
    approval: _approval,
    ...draft
  } = structuredClone(document);
  void _log;
  void _appendix;
  void _approval;
  const evidenceBindings: AuthoredEvidenceDocument["evidenceBindings"] = [];
  const groups = Object.fromEntries(
    AuthoredArtifactKindSchema.options.map((kind) => [
      kind,
      draft[kind].map((artifact, artifactIndex) => {
        const { sourceReferences, ...content } = artifact;
        const referenceHandles = sourceReferences.map((reference) => {
          const matchingChoices = catalogue.choices.filter(
            ({ reference: stored }) =>
              stored.documentId === reference.documentId &&
              stored.chunkId === reference.chunkId &&
              stored.pageNumber === reference.pageNumber &&
              stored.sectionHeading === reference.sectionHeading &&
              stored.sourceAuthority === reference.sourceAuthority &&
              stored.shortEvidenceSnippet.includes(
                reference.shortEvidenceSnippet,
              ),
          );
          const choice =
            matchingChoices.find(
              ({ reference: stored }) =>
                stored.shortEvidenceSnippet === reference.shortEvidenceSnippet,
            ) ?? matchingChoices[0];
          if (!choice)
            throw new Error(
              "The authored fixture uses evidence outside the supplied catalogue.",
            );
          return choice.handle;
        });
        evidenceBindings.push({
          artifactKind: kind,
          artifactIndex,
          referenceHandles: [...new Set(referenceHandles)],
        });
        return content;
      }),
    ]),
  );
  return AuthoredEvidenceDocumentSchema.parse({
    ...draft,
    ...groups,
    evidenceBindings,
  });
}
