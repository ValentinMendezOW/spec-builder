import { z } from "zod";
import { createHash } from "node:crypto";
import {
  ReadinessAnalysisSchema,
  SourceReferenceSchema,
  type CanonicalProject,
  type ReadinessAnalysis,
  type SourceReference,
} from "@/lib/schemas";
import {
  ReadinessEvidenceCorrectionSchema,
  ReadinessEvidenceRepairSchema,
  type ReadinessEvidenceRepair,
} from "@/lib/schemas/readiness-evidence-repair";
import { validateSourceReference } from "@/lib/validation/deterministic-validator";

export const READINESS_REPAIR_PROMPT =
  "prompts/readiness-semantic-repair-v3.md";

export const MAX_READINESS_EVIDENCE_CHOICES = 1_000;
export class ReadinessEvidenceScopeError extends Error {
  readonly code = "MODEL_INPUT_TOO_LARGE";
}
export type ReadinessEvidenceChoice = {
  handle: string;
  reference: SourceReference;
};

function referenceKey(reference: SourceReference): string {
  return JSON.stringify([
    reference.documentId,
    reference.chunkId,
    reference.pageNumber,
    reference.sectionHeading,
    reference.shortEvidenceSnippet,
    reference.sourceAuthority,
  ]);
}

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

export function buildReadinessEvidenceCatalogue(
  project: CanonicalProject,
  original: Pick<ReadinessAnalysis, "clarificationQuestions">,
): ReadinessEvidenceChoice[] {
  const references = new Map<string, SourceReference>();
  const add = (reference: SourceReference) => {
    if (!isExactReadinessReference(project, reference)) return;
    const stored = SourceReferenceSchema.parse(reference);
    references.set(referenceKey(stored), stored);
    if (references.size > MAX_READINESS_EVIDENCE_CHOICES)
      throw new ReadinessEvidenceScopeError(
        "The selected evidence exceeds the bounded repair catalogue.",
      );
  };
  exactReadinessReferenceCatalogue(project).forEach(add);
  for (const question of original.clarificationQuestions) {
    for (const reference of question.sourceReferences) {
      if (isExactReadinessReference(project, reference)) add(reference);
      // Preserve a supported original quotation even when its locator was invented.
      for (const source of project.sources) {
        if (!source.included || source.extractionStatus !== "Extracted")
          continue;
        for (const chunk of source.chunks) {
          if (
            !reference.shortEvidenceSnippet.trim() ||
            !chunk.text.includes(reference.shortEvidenceSnippet)
          )
            continue;
          add({
            documentId: source.documentId,
            chunkId: chunk.chunkId,
            pageNumber: chunk.pageNumber,
            sectionHeading: chunk.sectionHeading,
            sourceAuthority: source.authority,
            shortEvidenceSnippet: reference.shortEvidenceSnippet,
          });
        }
      }
    }
  }
  return [...references.values()].map((reference, index) => ({
    handle: `evidence-${String(index + 1).padStart(4, "0")}`,
    reference,
  }));
}

export function requiredReadinessQuotationChoices(
  project: CanonicalProject,
  question: ReadinessAnalysis["clarificationQuestions"][number],
  catalogue: readonly ReadinessEvidenceChoice[],
) {
  return [
    ...new Set(
      question.sourceReferences
        .filter((reference) => !isExactReadinessReference(project, reference))
        .map((reference) => reference.shortEvidenceSnippet),
    ),
  ]
    .map((shortEvidenceSnippet) => ({
      shortEvidenceSnippet,
      referenceHandles: catalogue
        .filter(
          (choice) =>
            choice.reference.shortEvidenceSnippet === shortEvidenceSnippet,
        )
        .map((choice) => choice.handle),
    }))
    .filter((choice) => choice.referenceHandles.length > 0);
}

export function verifiedEvidenceHandleSchema(
  catalogue: readonly ReadinessEvidenceChoice[],
  maximumChoices = MAX_READINESS_EVIDENCE_CHOICES,
) {
  const handles = catalogue.map((choice) => choice.handle);
  if (
    handles.length > maximumChoices ||
    new Set(handles).size !== handles.length
  )
    throw new Error("Repair evidence handles must be bounded and unique.");
  return handles.length
    ? z.array(z.enum(handles as [string, ...string[]])).max(12)
    : z.array(z.string().min(1).max(32)).max(0);
}

export function expandVerifiedEvidenceHandles(
  project: CanonicalProject,
  referenceHandles: string[],
  catalogue: readonly ReadinessEvidenceChoice[],
): SourceReference[] {
  const parsed =
    verifiedEvidenceHandleSchema(catalogue).parse(referenceHandles);
  if (new Set(parsed).size !== parsed.length)
    throw new Error("Evidence handles cannot repeat within a selection.");
  return parsed.map((handle) => {
    const reference = catalogue.find(
      (choice) => choice.handle === handle,
    )?.reference;
    if (!reference || !isExactReadinessReference(project, reference))
      throw new Error("Evidence handle no longer matches its selected source.");
    return structuredClone(reference);
  });
}

export function readinessRepairSchema(
  catalogue: readonly ReadinessEvidenceChoice[],
) {
  return ReadinessEvidenceRepairSchema.extend({
    corrections: z
      .array(
        ReadinessEvidenceCorrectionSchema.extend({
          referenceHandles: verifiedEvidenceHandleSchema(catalogue),
        }),
      )
      .max(12),
  });
}

export function applyReadinessMetadataRepair(
  project: CanonicalProject,
  original: ReadinessAnalysis,
  repair: ReadinessEvidenceRepair,
  suppliedCatalogue?: ReadinessEvidenceChoice[],
): ReadinessAnalysis {
  const catalogue = buildReadinessEvidenceCatalogue(project, original);
  if (
    suppliedCatalogue &&
    JSON.stringify(suppliedCatalogue) !== JSON.stringify(catalogue)
  )
    throw new Error(
      "Evidence catalogue no longer matches the current selected-source scope.",
    );
  const parsed = readinessRepairSchema(catalogue).parse(repair);
  const next = structuredClone(original);
  if (parsed.corrections.length !== original.clarificationQuestions.length)
    throw new Error(
      "Every original clarification must retain its metadata row.",
    );
  const indices = new Set<number>();
  const choices = new Map(
    catalogue.map((choice) => [choice.handle, choice.reference]),
  );
  const originalIds = new Set(
    original.clarificationQuestions.map((question) => question.questionId),
  );
  for (const correction of parsed.corrections) {
    const question = next.clarificationQuestions[correction.questionIndex];
    if (!question || indices.has(correction.questionIndex))
      throw new Error(
        "Clarification correction indices must be complete and unique.",
      );
    indices.add(correction.questionIndex);
    if (
      new Set(correction.referenceHandles).size !==
      correction.referenceHandles.length
    )
      throw new Error("A correction cannot repeat an evidence handle.");
    const validOriginal = question.sourceReferences.filter((reference) =>
      isExactReadinessReference(project, reference),
    );
    const selected = correction.referenceHandles.map((handle) => {
      const reference = choices.get(handle);
      if (!reference || !isExactReadinessReference(project, reference))
        throw new Error(
          "Evidence handle is unknown or no longer matches its selected source.",
        );
      return reference;
    });
    const merged = [
      ...new Map(
        [...validOriginal, ...selected].map((reference) => [
          referenceKey(reference),
          reference,
        ]),
      ).values(),
    ];
    for (const required of requiredReadinessQuotationChoices(
      project,
      question,
      catalogue,
    )) {
      if (
        !merged.some(
          (reference) =>
            reference.shortEvidenceSnippet === required.shortEvidenceSnippet,
        )
      )
        throw new Error(
          "Supported evidence needs corrected source metadata rather than removal.",
        );
    }
    if (
      original.clarificationQuestions.filter(
        (entry) => entry.questionId === question.questionId,
      ).length > 1
    ) {
      const base = `cq-repaired-${createHash("sha256").update(`${project.metadata.projectId}:${original.analysisId}:${correction.questionIndex}:${question.questionId}`).digest("hex").slice(0, 40)}`;
      let id = base;
      for (let suffix = 1; originalIds.has(id) && suffix <= 12; suffix++)
        id = `${base}-${suffix}`;
      if (originalIds.has(id))
        throw new Error("A repaired question ID must be unique.");
      question.questionId = id;
      originalIds.add(id);
    }
    if (
      question.stakeholderId &&
      !project.stakeholderInputs.some(
        (entry) => entry.stakeholderId === question.stakeholderId,
      )
    )
      question.stakeholderId = null;
    question.sourceReferences = structuredClone(merged);
  }
  if (hasReadinessSemanticIssues(readinessSemanticIssues(project, next)))
    throw new Error(
      "Repaired readiness still fails exact semantic validation.",
    );
  return ReadinessAnalysisSchema.parse(next);
}
