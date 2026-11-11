import { z } from "zod";
import {
  ClarificationSuggestionSchema,
  OutputLanguageSchema,
} from "@/lib/schemas/canonical";

/** A bound on one model request, never a limit on the intake question list. */
export const MAX_CLARIFICATION_BATCH = 40;
const questionId = z.string().trim().min(1).max(160);
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);

export const ClarificationBatchRequestSchema = z
  .object({
    questionIds: z.array(questionId).min(1).max(MAX_CLARIFICATION_BATCH),
    outputLanguage: z.enum(["English", "Spanish"]).optional(),
    responseLanguage: OutputLanguageSchema.optional(),
    demoFixture: z.boolean().optional(),
  })
  .strict()
  .refine(
    (input) =>
      !input.outputLanguage ||
      !input.responseLanguage ||
      input.outputLanguage === input.responseLanguage,
    {
      path: ["responseLanguage"],
      message: "Choose one consistent response language.",
    },
  )
  .refine(
    (input) => new Set(input.questionIds).size === input.questionIds.length,
    {
      path: ["questionIds"],
      message: "Choose each question only once.",
    },
  );

export const ClarificationBatchSuggestionSchema =
  ClarificationSuggestionSchema.extend({
    questionId,
    requiresSpecificResolution: z.boolean(),
  });
export const ClarificationBatchSuggestionResultSchema = z
  .object({
    proposalEventId: z.string().min(1).max(160).optional(),
    inputFingerprint: fingerprint,
    suggestions: z
      .array(ClarificationBatchSuggestionSchema)
      .min(1)
      .max(MAX_CLARIFICATION_BATCH),
    humanReviewRequired: z.literal(true),
    model: z.string().min(1),
    latencyMs: z.number().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
    demoFixture: z.boolean().optional(),
  })
  .strict();
export type ClarificationBatchSuggestionResult = z.infer<
  typeof ClarificationBatchSuggestionResultSchema
>;

export const ClarificationBatchApplySchema = z
  .object({
    proposalEventId: z.string().min(1).max(160).optional(),
    inputFingerprint: fingerprint,
    answers: z
      .array(
        z
          .object({
            questionId,
            response: z.string().trim().min(10).max(4_000),
            disposition: z.enum([
              "Answered",
              "Deferred",
              "Not applicable",
              "Continue with assumption",
            ]),
            confirmed: z.literal(true),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_CLARIFICATION_BATCH),
    actorId: z.string().trim().min(1).max(160).optional(),
    actorDisplayName: z.string().trim().min(1).max(200).optional(),
    demoFixture: z.boolean().optional(),
  })
  .strict()
  .refine(
    (input) =>
      new Set(input.answers.map((entry) => entry.questionId)).size ===
      input.answers.length,
    {
      path: ["answers"],
      message: "Confirm each question only once.",
    },
  );
export type ClarificationBatchApply = z.infer<
  typeof ClarificationBatchApplySchema
>;
