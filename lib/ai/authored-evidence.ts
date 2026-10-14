import { createHash } from "node:crypto";
import { z } from "zod";
import {
  AuthoredArtifactKindSchema,
  AuthoredEvidenceLeafDocumentSchema,
  type AuthoredEvidenceLeafDocument,
} from "@/lib/schemas/authored-evidence";
import {
  PRDDocumentSchema,
  SourceReferenceSchema,
  type CanonicalProject,
  type SourceReference,
} from "@/lib/schemas/canonical";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";
import { structuredOutputFormat } from "@/lib/ai/structured-output-format";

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

export function authoredEvidenceSchema(catalogue: AuthoredEvidenceCatalogue) {
  const handles = catalogue.choices.map((choice) => choice.handle);
  if (new Set(handles).size !== handles.length)
    throw new Error("Authoring evidence handles must be unique.");
  const referenceHandles = handles.length
    ? z.array(z.enum(handles as [string, ...string[]])).max(12)
    : z.array(z.string().min(1).max(32)).max(0);
  const schema = AuthoredEvidenceLeafDocumentSchema.extend({
    sections: z
      .array(
        AuthoredEvidenceLeafDocumentSchema.shape.sections.element.extend({
          referenceHandles,
        }),
      )
      .min(1),
    objectives: z.array(
      AuthoredEvidenceLeafDocumentSchema.shape.objectives.element.extend({
        referenceHandles,
      }),
    ),
    userJourneys: z.array(
      AuthoredEvidenceLeafDocumentSchema.shape.userJourneys.element.extend({
        referenceHandles,
      }),
    ),
    requirements: z
      .array(
        AuthoredEvidenceLeafDocumentSchema.shape.requirements.element.extend({
          referenceHandles,
        }),
      )
      .min(8)
      .max(12),
    dependencies: z.array(
      AuthoredEvidenceLeafDocumentSchema.shape.dependencies.element.extend({
        referenceHandles,
      }),
    ),
    decisions: z.array(
      AuthoredEvidenceLeafDocumentSchema.shape.decisions.element.extend({
        referenceHandles,
      }),
    ),
  });
  assertAuthoredEnumBudget(schema);
  return schema;
}

/** Count the actual provider JSON schema, including all non-evidence enums. */
export function assertAuthoredEnumBudget(schema: z.ZodType): void {
  structuredOutputFormat(schema, "authored_evidence");
}

export function expandAuthoredEvidence(
  project: CanonicalProject,
  wire: AuthoredEvidenceLeafDocument,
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
  if (
    AuthoredArtifactKindSchema.options.reduce(
      (total, kind) => total + parsed[kind].length,
      0,
    ) > 300
  )
    throw new Error(
      "The authored artifact count exceeds the bounded evidence scope.",
    );
  const document = structuredClone(parsed);
  const referencesByHandle = new Map(
    catalogue.choices.map((choice) => [choice.handle, choice.reference]),
  );
  const usedReferences: SourceReference[] = [];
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
        artifacts.map(({ referenceHandles, ...artifact }) => {
          if (new Set(referenceHandles).size !== referenceHandles.length)
            throw new Error("Authoring evidence selections must be unique.");
          const references = referenceHandles.map((handle) => {
            const reference = referencesByHandle.get(handle);
            if (!reference || !isExactReadinessReference(project, reference))
              throw new Error(
                "Authoring selected invalid or stale source evidence.",
              );
            return structuredClone(reference);
          });
          usedReferences.push(...references);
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
      ...new Set(usedReferences.map((reference) => reference.documentId)),
    ],
    approval: null,
  });
}

/** Deterministic fixture adapter for the mock provider; never used by live providers. */
export function authoredFixtureWire(
  document: z.infer<typeof PRDDocumentSchema>,
  catalogue: AuthoredEvidenceCatalogue,
): AuthoredEvidenceLeafDocument {
  const {
    changeLog: _log,
    sourceAppendix: _appendix,
    approval: _approval,
    ...draft
  } = structuredClone(document);
  void _log;
  void _appendix;
  void _approval;
  const groups = Object.fromEntries(
    AuthoredArtifactKindSchema.options.map((kind) => [
      kind,
      draft[kind].map((artifact) => {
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
        return { ...content, referenceHandles: [...new Set(referenceHandles)] };
      }),
    ]),
  );
  return AuthoredEvidenceLeafDocumentSchema.parse({
    ...draft,
    ...groups,
  });
}
