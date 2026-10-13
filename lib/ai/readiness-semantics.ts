import { z } from "zod";
import {
  SourceReferenceSchema,
  type CanonicalProject,
  type ReadinessAnalysis,
  type SourceReference,
} from "@/lib/schemas";
import {
  ReadinessMetadataCorrectionSchema,
  ReadinessSemanticRepairSchema,
  type ReadinessSemanticRepair,
} from "@/lib/schemas/readiness-repair";
import { validateSourceReference } from "@/lib/validation/deterministic-validator";

export const READINESS_REPAIR_PROMPT =
  "prompts/readiness-semantic-repair-v1.md";

/** Readiness metadata repair requires literal quotations and exact source metadata. */
export function isExactReadinessReference(
  project: CanonicalProject,
  reference: SourceReference,
): boolean {
  if (validateSourceReference(project, reference).length > 0) return false;
  const source = project.sources.find(
    (entry) => entry.documentId === reference.documentId,
  );
  const chunk = source?.chunks.find(
    (entry) => entry.chunkId === reference.chunkId,
  );
  return Boolean(
    source?.included &&
      source.extractionStatus === "Extracted" &&
      chunk &&
      reference.pageNumber === chunk.pageNumber &&
      reference.sectionHeading === chunk.sectionHeading &&
      reference.shortEvidenceSnippet.trim() &&
      chunk.text.includes(reference.shortEvidenceSnippet),
  );
}

export function readinessSemanticIssues(
  project: CanonicalProject,
  readiness: ReadinessAnalysis,
): {
  questionLimit: number;
  invalidReferences: number;
  unknownStakeholders: number;
  duplicateIds: number;
} {
  const questions = readiness.clarificationQuestions;
  return {
    questionLimit: questions.length > 12 ? 1 : 0,
    invalidReferences: questions.reduce(
      (total, question) =>
        total +
        question.sourceReferences.filter(
          (reference) => !isExactReadinessReference(project, reference),
        ).length,
      0,
    ),
    unknownStakeholders: questions.filter(
      (question) =>
        question.stakeholderId &&
        !project.stakeholderInputs.some(
          (entry) => entry.stakeholderId === question.stakeholderId,
        ),
    ).length,
    duplicateIds:
      questions.length -
      new Set(questions.map((question) => question.questionId)).size,
  };
}

export function hasReadinessSemanticIssues(
  issues: ReturnType<typeof readinessSemanticIssues>,
): boolean {
  return Object.values(issues).some((count) => count > 0);
}

export function exactReadinessReferenceCatalogue(
  project: CanonicalProject,
): SourceReference[] {
  return project.sources
    .filter(
      (source) => source.included && source.extractionStatus === "Extracted",
    )
    .flatMap((source) =>
      source.chunks.map((chunk) => ({
        documentId: source.documentId,
        chunkId: chunk.chunkId,
        pageNumber: chunk.pageNumber,
        sectionHeading: chunk.sectionHeading,
        shortEvidenceSnippet: chunk.text.slice(0, 500).trim(),
        sourceAuthority: source.authority,
      })),
    )
    .filter((reference) => isExactReadinessReference(project, reference));
}

export function readinessRepairSchema(project: CanonicalProject) {
  const references = exactReadinessReferenceCatalogue(project);
  const documentIds = [
    ...new Set(references.map((reference) => reference.documentId)),
  ];
  const chunkIds = [
    ...new Set(references.map((reference) => reference.chunkId)),
  ];
  const stakeholderIds = project.stakeholderInputs.map(
    (entry) => entry.stakeholderId,
  );
  const referenceSchema = references.length
    ? SourceReferenceSchema.extend({
        documentId: z.enum(documentIds as [string, ...string[]]),
        chunkId: z.enum(chunkIds as [string, ...string[]]),
      })
    : SourceReferenceSchema;
  return ReadinessSemanticRepairSchema.extend({
    corrections: z
      .array(
        ReadinessMetadataCorrectionSchema.extend({
          stakeholderId: stakeholderIds.length
            ? z.enum(stakeholderIds as [string, ...string[]]).nullable()
            : z.null(),
          sourceReferences: z.array(referenceSchema),
        }),
      )
      .max(12),
  });
}

export function applyReadinessMetadataRepair(
  project: CanonicalProject,
  original: ReadinessAnalysis,
  repair: ReadinessSemanticRepair,
): ReadinessAnalysis {
  const next = structuredClone(original);
  if (repair.corrections.length !== original.clarificationQuestions.length)
    throw new Error(
      "Every original clarification must retain its metadata row.",
    );
  const indices = new Set<number>();
  for (const correction of repair.corrections) {
    const question = next.clarificationQuestions[correction.questionIndex];
    if (!question || indices.has(correction.questionIndex))
      throw new Error(
        "Clarification correction indices must be complete and unique.",
      );
    indices.add(correction.questionIndex);
    const hasUniqueId =
      original.clarificationQuestions.filter(
        (entry) => entry.questionId === question.questionId,
      ).length === 1;
    if (hasUniqueId && correction.questionId !== question.questionId)
      throw new Error(
        "An already unique clarification ID cannot change during metadata repair.",
      );
    const hasKnownOwner =
      question.stakeholderId === null ||
      project.stakeholderInputs.some(
        (entry) => entry.stakeholderId === question.stakeholderId,
      );
    if (hasKnownOwner && correction.stakeholderId !== question.stakeholderId)
      throw new Error(
        "An existing stakeholder assignment cannot change during metadata repair.",
      );
    // Existing valid evidence must not disappear during a metadata repair.
    const validOriginal = question.sourceReferences.filter((reference) =>
      isExactReadinessReference(project, reference),
    );
    if (
      validOriginal.some(
        (reference) =>
          !correction.sourceReferences.some(
            (candidate) =>
              JSON.stringify(candidate) === JSON.stringify(reference),
          ),
      )
    )
      throw new Error("A metadata repair cannot remove valid source evidence.");
    // A mistyped identifier must be corrected when its literal evidence is present.
    // Only references whose snippets have no supplied support may disappear.
    for (const reference of question.sourceReferences) {
      const supportingChunks = project.sources
        .filter(
          (source) =>
            source.included && source.extractionStatus === "Extracted",
        )
        .flatMap((source) =>
          source.chunks
            .filter(
              (chunk) =>
                reference.shortEvidenceSnippet.trim() &&
                chunk.text.includes(reference.shortEvidenceSnippet),
            )
            .map((chunk) => ({
              documentId: source.documentId,
              chunkId: chunk.chunkId,
            })),
        );
      if (
        supportingChunks.length &&
        !correction.sourceReferences.some(
          (candidate) =>
            isExactReadinessReference(project, candidate) &&
            candidate.shortEvidenceSnippet === reference.shortEvidenceSnippet &&
            supportingChunks.some(
              (chunk) =>
                candidate.documentId === chunk.documentId &&
                candidate.chunkId === chunk.chunkId,
            ),
        )
      )
        throw new Error(
          "Supported evidence needs corrected source metadata rather than removal.",
        );
    }
    question.questionId = correction.questionId;
    question.stakeholderId = correction.stakeholderId;
    question.sourceReferences = structuredClone(correction.sourceReferences);
  }
  if (hasReadinessSemanticIssues(readinessSemanticIssues(project, next)))
    throw new Error(
      "Repaired readiness still fails exact semantic validation.",
    );
  return next;
}
