import { describe, expect, it } from "vitest";
import {
  defaultOnboardingDraft,
  OnboardingDraftSchema,
  onboardingContext,
} from "@/lib/api/onboarding-schema";
import { onboardingProjectInput } from "@/components/GuidedOnboarding";
import {
  onboardingUnknownTopics,
  recordOnboardingUnknown,
} from "@/lib/ux/onboarding-guidance";
import {
  captureOnboardingExampleOwnership,
  createOnboardingExample,
  localizeOwnedOnboardingExample,
} from "@/lib/ux/onboarding-example";

describe("ideation context pending notes", () => {
  it.each(["en", "es"] as const)(
    "records unknowns in the existing %s fields without granting an answer or approval",
    (language) => {
      const draft = createOnboardingExample(language);
      const before = structuredClone(draft);
      const withRules = recordOnboardingUnknown(draft, "rules", language)!;
      const withAudience = recordOnboardingUnknown(
        withRules,
        "audience",
        language,
      )!;
      expect(OnboardingDraftSchema.parse(withAudience)).toEqual(withAudience);
      expect(withRules.inScope).toContain(draft.inScope);
      expect(withAudience.targetAudience.slice(0, -1)).toEqual(
        draft.targetAudience,
      );
      const pending = onboardingUnknownTopics(withAudience, language).filter(
        (topic) => topic.recorded,
      );
      expect(pending.map((topic) => topic.id)).toEqual(["audience", "rules"]);
      expect(
        pending.every((topic) => topic.ownerName === draft.productOwner),
      ).toBe(true);
      expect(pending.find((topic) => topic.id === "rules")).toMatchObject({
        step: "scope",
        field: "inScope",
      });
      expect(onboardingContext(withAudience).scopeNotes).toContain(
        withRules.inScope,
      );
      const input = onboardingProjectInput(withAudience);
      for (const field of [
        "clarificationAnswers",
        "approvals",
        "readinessReport",
        "prd",
      ])
        expect(input).not.toHaveProperty(field);
      expect(draft).toEqual(before);
    },
  );

  it("does not duplicate or translate human-recorded pending notes after a locale change", () => {
    const draft = recordOnboardingUnknown(
      createOnboardingExample("es"),
      "dependencies",
      "es",
    )!;
    const switched = recordOnboardingUnknown(draft, "dependencies", "en")!;
    expect(switched).toEqual(draft);
    const pending = onboardingUnknownTopics(switched, "en").find(
      (topic) => topic.id === "dependencies",
    )!;
    expect(pending).toMatchObject({
      label: "Dependencies and teams",
      recorded: true,
    });
    expect(switched.inScope).toContain("Falta identificar las dependencias");
  });

  it("uses only registered owners and preserves unknown participation", () => {
    const draft = recordOnboardingUnknown(
      structuredClone(defaultOnboardingDraft),
      "evidence",
      "en",
    )!;
    const pending = onboardingUnknownTopics(draft, "en").find(
      (topic) => topic.id === "evidence",
    )!;
    expect(pending).toMatchObject({
      ownerName: "",
      ownerRole: "Business owner",
    });
    expect(draft.stakeholders).toEqual([]);
  });

  it("refuses an overflowing note without truncating the user's source context", () => {
    const draft = {
      ...structuredClone(defaultOnboardingDraft),
      inScope: "x".repeat(1500),
    };
    const before = structuredClone(draft);
    expect(recordOnboardingUnknown(draft, "rules", "es")).toBeNull();
    expect(draft).toEqual(before);
    draft.targetAudience = Array.from(
      { length: 100 },
      () => "Registered segment",
    );
    expect(recordOnboardingUnknown(draft, "audience", "en")).toBeNull();
    expect(draft.targetAudience).toHaveLength(100);
  });

  it.each(["English", "Spanish"] as const)(
    "keeps explicit %s document preference across interface switches",
    (outputLanguage) => {
      const draft = createOnboardingExample("en");
      draft.outputLanguage = outputLanguage;
      const es = localizeOwnedOnboardingExample(
        draft,
        captureOnboardingExampleOwnership(draft),
        "es",
      );
      const en = localizeOwnedOnboardingExample(es.draft, es.ownership, "en");
      expect(es.draft.outputLanguage).toBe(outputLanguage);
      expect(en.draft.outputLanguage).toBe(outputLanguage);
      expect(onboardingProjectInput(en.draft).outputLanguage).toBe(
        outputLanguage,
      );
    },
  );
});
