import { z } from "zod";
import {
  ClarificationQuestionSchema,
  ReadinessAnalysisSchema,
} from "@/lib/schemas/canonical";

export const IntakeConsistencyQuestionEvidenceSchema =
  ClarificationQuestionSchema.omit({ sourceReferences: true, status: true })
    .extend({ referenceHandles: z.array(z.string().min(1).max(32)).max(50) })
    .strict();

/** Private wire contract: providers select evidence, never reconstruct citations. */
export const IntakeConsistencyEvidenceSchema = ReadinessAnalysisSchema.extend({
  clarificationQuestions: z
    .array(IntakeConsistencyQuestionEvidenceSchema)
    .max(40),
}).strict();

export type IntakeConsistencyEvidence = z.infer<
  typeof IntakeConsistencyEvidenceSchema
>;
