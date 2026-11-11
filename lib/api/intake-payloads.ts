import { z } from "zod";
import {
  ClarificationTargetRoleSchema,
  DraftFeedbackSchema,
  IntakeBlockerResolutionSchema,
  OutputLanguageSchema,
} from "@/lib/schemas";

/** Operation narrative language is independent of the saved document language. */
export const OperationLanguagePayloadSchema = z
  .object({
    responseLanguage: OutputLanguageSchema.optional(),
    demoFixture: z.boolean().optional(),
  })
  .strict();

export const RevisionPayloadSchema = OperationLanguagePayloadSchema.extend({
  findingIds: z.array(z.string().min(1).max(160)).max(100).default([]),
});

export const StakeholderPayloadSchema = z
  .object({
    stakeholderId: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/)
      .max(160)
      .optional(),
    name: z.string().trim().min(1).max(200),
    targetRole: ClarificationTargetRoleSchema,
    inputStatus: z.enum(["Pending", "Contributed", "Not required"]),
    response: z.string().trim().max(4_000).default(""),
  })
  .strict()
  .superRefine((entry, context) => {
    if (entry.inputStatus !== "Pending" && entry.response.length < 10)
      context.addIssue({
        code: "custom",
        path: ["response"],
        message:
          "Record the contributor's input or why their input is not required (at least 10 characters).",
      });
  });
export const FeedbackPayloadSchema = DraftFeedbackSchema.pick({
  versionId: true,
  rating: true,
})
  .extend({
    sectionId: DraftFeedbackSchema.shape.sectionId.optional(),
    comment: DraftFeedbackSchema.shape.comment.default(""),
    actorDisplayName:
      DraftFeedbackSchema.shape.actorDisplayName.default("Product Owner"),
  })
  .strict();

export const ClarificationPayloadSchema = z
  .object({
    proposalEventId: z.string().min(1).max(160).optional(),
    responseLanguage: OutputLanguageSchema.optional(),
    demoFixture: z.boolean().optional(),
    questionId: z.string().trim().min(1).max(160),
    answer: z.string().trim().min(1).max(4_000).optional(),
    response: z.string().trim().min(1).max(4_000).optional(),
    disposition: z
      .enum([
        "Answered",
        "Deferred",
        "Not applicable",
        "Continue with assumption",
      ])
      .optional(),
    actorId: z.string().trim().min(1).max(160).optional(),
    actorDisplayName: z.string().trim().min(1).max(200).optional(),
  })
  .strict()
  .refine((payload) => Boolean(payload.response ?? payload.answer), {
    path: ["response"],
    message:
      "Write or explicitly confirm an answer or disposition rationale before submitting.",
  });

export const ResolveIntakeBlockerPayloadSchema =
  IntakeBlockerResolutionSchema.pick({
    response: true,
    evidence: true,
  })
    .extend({
      responseLanguage: OutputLanguageSchema.optional(),
      blockerId: z.string().trim().min(1).max(160),
      inputFingerprint: IntakeBlockerResolutionSchema.shape.inputFingerprint,
      sourceReferences:
        IntakeBlockerResolutionSchema.shape.sourceReferences.default([]),
      confirmed: z.literal(true),
      actorId: z.string().trim().min(1).max(160).optional(),
      actorDisplayName: z.string().trim().min(1).max(200).optional(),
    })
    .strict();

export const StartNewVersionPayloadSchema = z
  .object({
    reason: z.string().trim().min(10).max(2_000),
    scopeNotes: z.string().trim().max(4_000).optional(),
    outputLanguage: z.enum(["English", "Spanish"]).optional(),
    name: z.string().trim().min(1).max(200).optional(),
    targetAudience: z
      .array(z.string().trim().min(1).max(200))
      .min(1)
      .max(100)
      .optional(),
    targetRelease: z.string().trim().min(1).max(200).nullable().optional(),
    actorDisplayName: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const SetDocumentLanguagePayloadSchema = z
  .object({
    outputLanguage: z.enum(["English", "Spanish"]),
    actorDisplayName: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
