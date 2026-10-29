import { z } from "zod";

const id = z.string().trim().min(1).max(160);
export const TranslationLanguageSchema = z.enum(["en", "es"]);
export const TranslationResultSchema = z
  .object({
    text: z.string().min(1).max(12000),
    targetLanguage: TranslationLanguageSchema,
  })
  .strict();
export const DisplayTranslationSchema = TranslationResultSchema.extend({
  originalText: z.string().min(1).max(6000),
  originalHash: z.string().regex(/^[a-f0-9]{64}$/),
  model: z.string(),
  mode: z.enum(["demo", "live"]),
  generatedAt: z.string().datetime(),
}).strict();
export const DisplayTranslationLocatorSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("question"),
      id,
      field: z.enum(["question", "rationale"]),
    })
    .strict(),
  z
    .object({ kind: z.literal("blocker"), id, field: z.literal("description") })
    .strict(),
  z
    .object({
      kind: z.literal("finding"),
      id,
      field: z.enum(["explanation", "proposedRemediation"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("readiness"),
      id,
      field: z.enum([
        "confirmedInformation",
        "missingInformation",
        "contradictions",
        "ambiguities",
        "unsupportedAssumptions",
        "criticalBlockers",
        "nonBlockingGaps",
        "recommendedSourceAdditions",
      ]),
      index: z.number().int().min(0).max(999),
    })
    .strict(),
]);
export const DisplayTranslationRequestSchema = z
  .object({
    locator: DisplayTranslationLocatorSchema,
    targetLanguage: TranslationLanguageSchema,
    expectedHash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type TranslationLanguage = z.infer<typeof TranslationLanguageSchema>;
export type DisplayTranslationLocator = z.infer<
  typeof DisplayTranslationLocatorSchema
>;
export type DisplayTranslation = z.infer<typeof DisplayTranslationSchema>;
export type DisplayTranslationRequest = z.infer<
  typeof DisplayTranslationRequestSchema
>;
