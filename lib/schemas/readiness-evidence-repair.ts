import { z } from "zod";

// The model can select verified evidence only. It cannot return citation metadata.
export const ReadinessEvidenceCorrectionSchema = z
  .object({
    questionIndex: z.number().int().min(0).max(11),
    referenceHandles: z.array(z.string().min(1).max(32)).max(12),
  })
  .strict();

export const ReadinessEvidenceRepairSchema = z
  .object({ corrections: z.array(ReadinessEvidenceCorrectionSchema).max(12) })
  .strict();

export type ReadinessEvidenceRepair = z.infer<
  typeof ReadinessEvidenceRepairSchema
>;
