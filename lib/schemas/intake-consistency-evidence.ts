import { z } from "zod";
import {
  ClarificationQuestionSchema,
  ReadinessAnalysisSchema,
} from "@/lib/schemas/canonical";

export const IntakeConsistencyQuestionEvidenceSchema =
  ClarificationQuestionSchema.omit({ sourceReferences: true, status: true })
    .extend({ referenceHandles: z.array(z.string().min(1).max(32)).max(50) })
    .strict();

export const ActiveIntakeConflictSchema = z
  .object({
    classification: z.literal("Active conflict"),
    description: z.string().trim().min(10).max(2_000),
    questionIndex: z.number().int().min(0).max(39),
  })
  .strict();

export const RecordedIntakeResolutionSchema = z
  .object({
    classification: z.literal("Recorded resolution"),
    resolutionHandle: z.string().min(1).max(32),
    observation: z.string().trim().min(10).max(2_000),
  })
  .strict();

/** Private wire contract: providers select evidence, never reconstruct citations. */
export const IntakeConsistencyEvidenceSchema = ReadinessAnalysisSchema.extend({
  clarificationQuestions: z
    .array(IntakeConsistencyQuestionEvidenceSchema)
    .max(40),
})
  .omit({ contradictions: true, criticalBlockers: true })
  .extend({
    assessments: z
      .array(
        z.discriminatedUnion("classification", [
          ActiveIntakeConflictSchema,
          RecordedIntakeResolutionSchema,
        ]),
      )
      .max(40),
  })
  .strict();

export type IntakeConsistencyEvidence = z.infer<
  typeof IntakeConsistencyEvidenceSchema
>;
