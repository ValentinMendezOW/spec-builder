import { z } from "zod";
import { ClarificationTargetRoleSchema } from "@/lib/schemas";

/** Auxiliary intake data, deliberately outside the canonical document contract. */
export const OnboardingDraftSchema = z
  .object({
    step: z.enum([
      "problem",
      "outcomes",
      "scope",
      "stakeholders",
      "sources",
      "quality",
    ]),
    name: z.string().max(200),
    product: z.string().max(200),
    businessDomain: z.string().max(200),
    businessOwner: z.string().max(200),
    productOwner: z.string().max(200),
    targetAudience: z.array(z.string().max(200)).max(100),
    targetRelease: z.string().max(100).nullable(),
    outputLanguage: z.enum(["English", "Spanish"]),
    riskClassification: z.enum(["Low", "Moderate", "High", "Critical"]),
    technologyProfileId: z.enum([
      "generic-banking-web-application-v1",
      "generic-api-and-microservice-v1",
    ]),
    businessProblem: z.string().max(1_000),
    outcomes: z.string().max(1_000),
    inScope: z.string().max(1_500),
    outOfScope: z.string().max(1_500),
    stakeholders: z
      .array(
        z
          .object({
            name: z.string().max(200),
            role: ClarificationTargetRoleSchema,
          })
          .strict(),
      )
      .max(40),
    sourcePlan: z.string().max(500),
    qualityGuide: z.string().max(700),
    qualityReviewer: z
      .string()
      .max(200)
      .regex(/^[^\r\n]*$/),
    qualityThreshold: z.number().int().min(1).max(100),
  })
  .strict();

export type OnboardingDraft = z.infer<typeof OnboardingDraftSchema>;

export const defaultOnboardingDraft: OnboardingDraft = {
  step: "problem",
  name: "",
  product: "",
  businessDomain: "",
  businessOwner: "",
  productOwner: "",
  targetAudience: [],
  targetRelease: null,
  outputLanguage: "English",
  riskClassification: "Moderate",
  technologyProfileId: "generic-banking-web-application-v1",
  businessProblem: "",
  outcomes: "",
  inScope: "",
  outOfScope: "",
  stakeholders: [],
  sourcePlan: "",
  qualityGuide: "",
  qualityReviewer: "",
  qualityThreshold: 75,
};

export const OnboardingDraftIdSchema = z.uuid();
export const SaveOnboardingDraftSchema = z
  .object({
    draft: OnboardingDraftSchema,
    expectedRevision: z.number().int().nonnegative().nullable(),
  })
  .strict();

export interface SavedOnboardingDraft {
  draftId: string;
  draft: OnboardingDraft;
  revision: number;
  updatedAt: string;
}

/** Preserve authored words; headings distinguish a source plan from actual evidence. */
export function onboardingContext(draft: OnboardingDraft): {
  notes: string;
  scopeNotes: string;
} {
  const notes = [
    // Explicit settings precede authored prose so pasted text cannot override
    // the configured reviewer or threshold through a coincidental note heading.
    `Domain Quality Guide threshold: ${draft.qualityThreshold}`,
    draft.qualityReviewer.trim() &&
      `Named requirements reviewer: ${draft.qualityReviewer.trim()}`,
    draft.businessProblem.trim() &&
      `Business problem: ${draft.businessProblem}`,
    draft.outcomes.trim() && `Desired outcomes: ${draft.outcomes}`,
    draft.sourcePlan.trim() &&
      `Planned sources (not yet uploaded evidence): ${draft.sourcePlan}`,
    draft.qualityGuide.trim() && `Domain Quality Guide: ${draft.qualityGuide}`,
  ]
    .filter(Boolean)
    .join("\n");
  const scopeNotes = [
    draft.inScope.trim() && `In scope: ${draft.inScope}`,
    draft.outOfScope.trim() && `Out of scope: ${draft.outOfScope}`,
  ]
    .filter(Boolean)
    .join("\n");
  return { notes, scopeNotes };
}
