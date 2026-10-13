import { z } from "zod";
import {
  ReadinessAnalysisSchema,
  type CanonicalProject,
  type ReadinessAnalysis,
} from "@/lib/schemas/canonical";
import {
  IntakeConsistencyEvidenceSchema,
  IntakeConsistencyQuestionEvidenceSchema,
  type IntakeConsistencyEvidence,
} from "@/lib/schemas/intake-consistency-evidence";
import {
  assertAuthoredEnumBudget,
  buildAuthoredEvidenceCatalogue,
  evidenceHash,
  type AuthoredEvidenceCatalogue,
} from "@/lib/ai/authored-evidence";
import { isExactReadinessReference } from "@/lib/ai/readiness-semantics";

export function intakeConsistencyEvidenceSchema(
  catalogue: AuthoredEvidenceCatalogue,
) {
  const handles = catalogue.choices.map((choice) => choice.handle);
  if (new Set(handles).size !== handles.length)
    throw new Error("Consistency evidence handles must be unique.");
  const referenceHandles = handles.length
    ? z.array(z.enum(handles as [string, ...string[]])).max(50)
    : z.array(z.string().min(1).max(32)).max(0);
  const schema = IntakeConsistencyEvidenceSchema.extend({
    clarificationQuestions: z
      .array(
        IntakeConsistencyQuestionEvidenceSchema.extend({ referenceHandles }),
      )
      .max(40),
  }).strict();
  assertAuthoredEnumBudget(schema);
  return schema;
}

export function expandIntakeConsistencyEvidence(
  project: CanonicalProject,
  raw: IntakeConsistencyEvidence,
  catalogue: AuthoredEvidenceCatalogue,
): ReadinessAnalysis {
  if (
    catalogue.projectId !== project.metadata.projectId ||
    evidenceHash(catalogue) !==
      evidenceHash(buildAuthoredEvidenceCatalogue(project))
  )
    throw new Error(
      "Consistency evidence no longer matches the selected sources.",
    );
  const wire = intakeConsistencyEvidenceSchema(catalogue).parse(raw);
  if (
    new Set(wire.clarificationQuestions.map((question) => question.questionId))
      .size !== wire.clarificationQuestions.length
  )
    throw new Error("Consistency question identifiers must be unique.");
  const choices = new Map(
    catalogue.choices.map((choice) => [choice.handle, choice.reference]),
  );
  return ReadinessAnalysisSchema.parse({
    ...wire,
    projectId: project.metadata.projectId,
    clarificationQuestions: wire.clarificationQuestions.map(
      ({ referenceHandles, ...question }) => {
        if (new Set(referenceHandles).size !== referenceHandles.length)
          throw new Error("Consistency evidence selections must be unique.");
        const sourceReferences = referenceHandles.map((handle) => {
          const reference = choices.get(handle);
          if (!reference || !isExactReadinessReference(project, reference))
            throw new Error(
              "Consistency evidence must be a literal selected source passage.",
            );
          return structuredClone(reference);
        });
        return {
          ...question,
          projectId: project.metadata.projectId,
          status: "Open",
          stakeholderId: project.stakeholderInputs.some(
            (entry) => entry.stakeholderId === question.stakeholderId,
          )
            ? question.stakeholderId
            : null,
          sourceReferences,
        };
      },
    ),
  });
}

/** Offline fixtures simulate selecting known passages; live providers never use this codec. */
export function intakeConsistencyFixtureWire(
  readiness: ReadinessAnalysis,
  catalogue: AuthoredEvidenceCatalogue,
): IntakeConsistencyEvidence {
  return IntakeConsistencyEvidenceSchema.parse({
    ...readiness,
    clarificationQuestions: readiness.clarificationQuestions.map(
      ({ sourceReferences, status: _status, ...question }) => {
        void _status;
        const referenceHandles = sourceReferences.map((reference) => {
          const choice = catalogue.choices.find(
            (entry) =>
              entry.reference.documentId === reference.documentId &&
              entry.reference.chunkId === reference.chunkId &&
              entry.reference.pageNumber === reference.pageNumber &&
              entry.reference.sectionHeading === reference.sectionHeading &&
              entry.reference.sourceAuthority === reference.sourceAuthority &&
              entry.reference.shortEvidenceSnippet.includes(
                reference.shortEvidenceSnippet,
              ),
          );
          if (!choice)
            throw new Error(
              "The offline consistency quotation is absent from the source catalogue.",
            );
          return choice.handle;
        });
        return {
          ...question,
          referenceHandles: [...new Set(referenceHandles)],
        };
      },
    ),
  });
}
