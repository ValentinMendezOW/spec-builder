import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  GuidedOnboarding,
  firstIncompleteOnboardingStep,
  onboardingProjectInput,
  onboardingSteps,
} from "@/components/GuidedOnboarding";
import {
  defaultOnboardingDraft,
  type OnboardingDraft,
} from "@/lib/api/onboarding-schema";

function completeDraft(): OnboardingDraft {
  return {
    ...structuredClone(defaultOnboardingDraft),
    step: "quality",
    name: " Continuidad del expediente ",
    product: " Shared dossier ",
    businessDomain: " Digital onboarding ",
    businessProblem:
      "Repeated uploads delay a customer moving between channels.",
    outcomes:
      "Reduce duplicate uploads; the product owner must confirm a target.",
    targetAudience: [" Applicants ", " Operations reviewers "],
    inScope: "Mobile and web onboarding.",
    outOfScope: "Branch handoff remains an open decision.",
    businessOwner: " Business sponsor ",
    productOwner: " Product owner ",
    outputLanguage: "Spanish",
    sourcePlan: "Controls memo to be uploaded; SME decision still needed.",
    stakeholders: [{ name: "Ana", role: "Risk or Control Reviewer" }],
    qualityReviewer: "Ana",
  };
}

describe("guided onboarding", () => {
  it("requires business context and accountable owners before creating an intake", () => {
    const draft = completeDraft();
    expect(firstIncompleteOnboardingStep(draft)).toBeNull();
    expect(
      firstIncompleteOnboardingStep({ ...draft, businessProblem: "  " }),
    ).toBe("problem");
    expect(firstIncompleteOnboardingStep({ ...draft, outcomes: "" })).toBe(
      "outcomes",
    );
    expect(
      firstIncompleteOnboardingStep({ ...draft, targetAudience: [" "] }),
    ).toBe("outcomes");
    expect(firstIncompleteOnboardingStep({ ...draft, inScope: "" })).toBe(
      "scope",
    );
    expect(firstIncompleteOnboardingStep({ ...draft, businessOwner: "" })).toBe(
      "stakeholders",
    );
    expect(firstIncompleteOnboardingStep({ ...draft, productOwner: "" })).toBe(
      "stakeholders",
    );
    expect(
      firstIncompleteOnboardingStep({ ...draft, qualityReviewer: "" }),
    ).toBe("quality");
  });

  it("retains uncertain scope, planned sources, and pending people without inventing evidence or decisions", () => {
    const draft = completeDraft();
    const before = structuredClone(draft);
    const input = onboardingProjectInput(draft);
    expect(input).toMatchObject({
      name: "Continuidad del expediente",
      product: "Shared dossier",
      targetAudience: ["Applicants", "Operations reviewers"],
      outputLanguage: "Spanish",
      targetRelease: null,
      onboarding: before,
    });
    expect(input).not.toHaveProperty("sources");
    expect(input).not.toHaveProperty("clarificationAnswers");
    expect(input).not.toHaveProperty("approvals");
    expect(input).not.toHaveProperty("qualityReport");
    expect(draft).toEqual(before);
    expect(
      firstIncompleteOnboardingStep({
        ...draft,
        sourcePlan: "",
        qualityGuide: "",
        stakeholders: [],
      }),
    ).toBeNull();
  });

  it("starts with a single focused, translated step without copying interface language into document content", () => {
    const spanish = renderToStaticMarkup(
      createElement(GuidedOnboarding, {
        language: "es",
        onCreateProject: async () => false,
      }),
    );
    const english = renderToStaticMarkup(
      createElement(GuidedOnboarding, {
        language: "en",
        onCreateProject: async () => false,
      }),
    );
    expect(spanish).toContain("¿Qué problema hay que resolver?");
    expect(spanish).toContain("Paso 1 de 6");
    expect(spanish).toContain('aria-current="step"');
    expect(english).toContain("What problem needs to be solved?");
    expect(english).not.toContain('name="qualityThreshold"');
    expect(defaultOnboardingDraft.outputLanguage).toBe("English");
    expect(onboardingSteps).toEqual([
      "problem",
      "outcomes",
      "scope",
      "stakeholders",
      "sources",
      "quality",
    ]);
  });
});
