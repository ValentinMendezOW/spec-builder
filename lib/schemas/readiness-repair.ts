import { z } from "zod";
import { ClarificationQuestionSchema } from "@/lib/schemas/canonical";

// Repair can change metadata only; questions, priorities and blockers stay intact.
export const ReadinessMetadataCorrectionSchema =
  ClarificationQuestionSchema.pick({
    questionId: true,
    stakeholderId: true,
    sourceReferences: true,
  }).extend({ questionIndex: z.number().int().min(0) });

export const ReadinessSemanticRepairSchema = z
  .object({ corrections: z.array(ReadinessMetadataCorrectionSchema).max(12) })
  .strict();

export type ReadinessSemanticRepair = z.infer<
  typeof ReadinessSemanticRepairSchema
>;
