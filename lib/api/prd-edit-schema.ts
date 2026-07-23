import { z } from "zod";

const changeReason = z
  .string()
  .trim()
  .min(1)
  .max(2_000)
  .default("Manual review edit");

export const PrdEditPayloadSchema = z.union([
  z
    .object({
      requirementId: z.string().min(1).max(160),
      description: z.string().trim().min(1).max(2_000),
      changeReason,
    })
    .strict(),
  z
    .object({
      requirementId: z.string().min(1).max(160),
      sourceChunkId: z.string().min(1).max(160),
      changeReason,
    })
    .strict(),
  z
    .object({
      sectionId: z.string().min(1).max(160),
      content: z.string().trim().min(1).max(30_000),
      changeReason,
    })
    .strict(),
]);
