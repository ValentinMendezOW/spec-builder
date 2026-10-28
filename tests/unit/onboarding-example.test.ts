import { describe, expect, it } from "vitest";
import {
  defaultOnboardingDraft,
  OnboardingDraftSchema,
} from "@/lib/api/onboarding-schema";
import {
  firstIncompleteOnboardingStep,
  onboardingProjectInput,
} from "@/components/GuidedOnboarding";
import {
  createOnboardingExample,
  fillEmptyOnboardingFields,
  captureOnboardingExampleOwnership,
  localizeOwnedOnboardingExample,
} from "@/lib/ux/onboarding-example";

describe("editable onboarding example", () => {
  it.each(["en", "es"] as const)(
    "provides schema-valid complete context in %s without evidence or approvals",
    (language) => {
      const draft = createOnboardingExample(language);
      expect(OnboardingDraftSchema.parse(draft)).toEqual(draft);
      expect(firstIncompleteOnboardingStep(draft)).toBeNull();
      expect(draft.name).toContain("Alta Digital PyME");
      for (const value of [
        draft.businessProblem,
        draft.outcomes,
        draft.inScope,
        draft.outOfScope,
        draft.sourcePlan,
        draft.qualityGuide,
        draft.businessOwner,
        draft.productOwner,
        draft.qualityReviewer,
      ])
        expect(value.trim()).not.toBe("");
      expect(draft.targetAudience.some((value) => value.trim())).toBe(true);
      expect(draft.outputLanguage).toBe(
        language === "es" ? "Spanish" : "English",
      );
      expect(draft.step).toBe("problem");
      // Optional contributors must not create extra questions merely by starting setup.
      expect(draft.stakeholders).toEqual([]);
      const input = onboardingProjectInput(draft);
      for (const key of [
        "sources",
        "sourceDocuments",
        "approvals",
        "clarificationAnswers",
        "qualityReport",
        "prd",
      ])
        expect(input).not.toHaveProperty(key);
    },
  );

  it("aligns fresh example prose and document language with the selected interface", () => {
    const english = createOnboardingExample("en");
    const spanish = createOnboardingExample("es");
    expect(english.name).toMatch(/^Example/);
    expect(spanish.name).toMatch(/^Ejemplo/);
    expect(english.businessProblem).toContain("Small-business");
    expect(spanish.businessProblem).toContain("Quienes");
    expect(spanish.outcomes).not.toBe(english.outcomes);
    expect(spanish.sourcePlan).not.toBe(english.sourcePlan);
    expect(spanish.outputLanguage).toBe("Spanish");
    expect(english.outputLanguage).toBe("English");
  });

  it("fills only empty context and preserves configured settings, progress and authored values", () => {
    const draft = {
      ...structuredClone(defaultOnboardingDraft),
      step: "scope" as const,
      name: "  My saved initiative  ",
      product: "Original product",
      businessProblem: "   ",
      outcomes: "Original measurable outcome",
      targetAudience: ["Original group", ""],
      stakeholders: [{ name: "Lucía", role: "Architect" as const }],
      targetRelease: "Original release",
      outputLanguage: "Spanish" as const,
      riskClassification: "Critical" as const,
      qualityThreshold: 91,
      technologyProfileId: "generic-api-and-microservice-v1" as const,
    };
    const before = structuredClone(draft);
    const filled = fillEmptyOnboardingFields(draft, "es");
    expect(draft).toEqual(before);
    expect(filled).toMatchObject({
      step: before.step,
      name: before.name,
      product: before.product,
      outcomes: before.outcomes,
      targetRelease: before.targetRelease,
      outputLanguage: before.outputLanguage,
      riskClassification: before.riskClassification,
      qualityThreshold: before.qualityThreshold,
      technologyProfileId: before.technologyProfileId,
      targetAudience: before.targetAudience,
      stakeholders: before.stakeholders,
    });
    expect(firstIncompleteOnboardingStep(filled)).toBeNull();
    expect(OnboardingDraftSchema.safeParse(filled).success).toBe(true);
    expect(filled.businessProblem).toBe(
      createOnboardingExample("es").businessProblem,
    );
    filled.targetAudience.push("New local group");
    filled.stakeholders[0]!.name = "Edited locally";
    expect(draft).toEqual(before);
  });

  it("returns independent arrays for each example and each empty-field application", () => {
    const first = createOnboardingExample("en");
    const second = createOnboardingExample("en");
    first.targetAudience.push("Only this example");
    first.stakeholders.push({ name: "Local contributor", role: "Architect" });
    expect(second).toEqual(createOnboardingExample("en"));
    const empty = structuredClone(defaultOnboardingDraft);
    empty.targetAudience = [" "];
    const filled = fillEmptyOnboardingFields(empty, "en");
    expect(filled.targetAudience).toEqual(second.targetAudience);
    filled.targetAudience.push("Only this result");
    expect(empty.targetAudience).toEqual([" "]);
    expect(defaultOnboardingDraft.targetAudience).toEqual([]);
  });

  it("updates only explicitly owned defaults, preserving edits, settings and the input record", () => {
    const draft = createOnboardingExample("en");
    const ownership = captureOnboardingExampleOwnership(draft);
    draft.businessProblem = "The accountable owner wrote this exact statement.";
    draft.outputLanguage = "Spanish";
    draft.step = "quality";
    const before = structuredClone(draft);
    const localized = localizeOwnedOnboardingExample(draft, ownership, "es");
    const spanish = createOnboardingExample("es");
    expect(localized.draft).toMatchObject({
      name: spanish.name,
      outcomes: spanish.outcomes,
      inScope: spanish.inScope,
      sourcePlan: spanish.sourcePlan,
      qualityGuide: spanish.qualityGuide,
      targetAudience: spanish.targetAudience,
      businessProblem: before.businessProblem,
      outputLanguage: "Spanish",
      step: "quality",
    });
    expect(localized.ownership).not.toHaveProperty("businessProblem");
    expect(draft).toEqual(before);
    expect(ownership.businessProblem).toBe(
      createOnboardingExample("en").businessProblem,
    );
    localized.draft.targetAudience.push("Only this result");
    expect(draft).toEqual(before);
  });

  it("does not infer example ownership from matching historical or intentionally edited words", () => {
    const historical = createOnboardingExample("en");
    expect(localizeOwnedOnboardingExample(historical, {}, "es").draft).toEqual(
      historical,
    );
    const owned = captureOnboardingExampleOwnership(historical);
    delete owned.outcomes;
    const localized = localizeOwnedOnboardingExample(historical, owned, "es");
    expect(localized.draft.outcomes).toBe(historical.outcomes);
    expect(localized.draft.inScope).toBe(createOnboardingExample("es").inScope);
  });
});
