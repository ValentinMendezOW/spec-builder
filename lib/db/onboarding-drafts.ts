import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import {
  OnboardingDraftIdSchema,
  OnboardingDraftSchema,
  SaveOnboardingDraftSchema,
  type SavedOnboardingDraft,
} from "@/lib/api/onboarding-schema";

function conflict(): never {
  throw Object.assign(
    new Error(
      "This intake was saved elsewhere. Reload the saved draft before continuing.",
    ),
    { code: "CONFLICT" },
  );
}

export async function getOnboardingDraft(
  rawId: string,
): Promise<SavedOnboardingDraft | null> {
  const draftId = OnboardingDraftIdSchema.parse(rawId);
  const record = await prisma.onboardingDraft.findUnique({
    where: { id: draftId },
  });
  return record
    ? {
        draftId,
        draft: OnboardingDraftSchema.parse(record.snapshot),
        revision: record.revision,
        updatedAt: record.updatedAt.toISOString(),
      }
    : null;
}

/** Compare-and-swap protects resumable setup from another tab's stale save. */
export async function saveOnboardingDraft(
  rawId: string,
  rawInput: unknown,
): Promise<SavedOnboardingDraft> {
  const draftId = OnboardingDraftIdSchema.parse(rawId);
  const input = SaveOnboardingDraftSchema.parse(rawInput);
  const snapshot = JSON.parse(
    JSON.stringify(input.draft),
  ) as Prisma.InputJsonValue;
  try {
    if (input.expectedRevision === null) {
      const record = await prisma.onboardingDraft.create({
        data: { id: draftId, snapshot, revision: 0 },
      });
      return {
        draftId,
        draft: input.draft,
        revision: record.revision,
        updatedAt: record.updatedAt.toISOString(),
      };
    }
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.onboardingDraft.updateMany({
        where: { id: draftId, revision: input.expectedRevision! },
        data: { snapshot, revision: { increment: 1 } },
      });
      if (updated.count !== 1) conflict();
      const record = await tx.onboardingDraft.findUniqueOrThrow({
        where: { id: draftId },
      });
      return {
        draftId,
        draft: input.draft,
        revision: record.revision,
        updatedAt: record.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") conflict();
    throw error;
  }
}
