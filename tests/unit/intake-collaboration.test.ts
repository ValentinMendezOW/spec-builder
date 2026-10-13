import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { CanonicalProjectSchema } from "@/lib/schemas";
import { publicProject } from "@/lib/api/project-service";
import { MockModelProvider, runLiveModelAction } from "@/lib/ai";
import { suggestClarificationAnswer } from "@/lib/ai/clarification-suggestion";
import {
  checkIntakeConsistency,
  intakeFingerprint,
} from "@/lib/ai/intake-consistency";
import {
  saveStakeholderInput,
  recordDraftFeedback,
} from "@/lib/workflow/intake-mutations";
import { runDemoAction } from "@/lib/workflow";
import { comparePrdVersions } from "@/lib/validation/version-changes";
import { calculateSectionQuality } from "@/lib/validation/section-quality";

describe("collaborative intake and review boundaries", () => {
  it("loads existing snapshots with safe defaults", () => {
    const legacy = JSON.parse(JSON.stringify(createDemoProject()));
    delete legacy.stakeholderInputs;
    delete legacy.draftFeedback;
    delete legacy.intakeConsistency;
    delete legacy.qualityReport.sectionScores;
    const loaded = CanonicalProjectSchema.parse(legacy);
    expect(loaded.stakeholderInputs).toEqual([]);
    expect(loaded.draftFeedback).toEqual([]);
    expect(loaded.intakeConsistency).toBeNull();
    expect(loaded.qualityReport?.sectionScores).toEqual([]);
  });

  it("asks about the real need, scope, each stakeholder, and source conflict before drafting", () => {
    const project = runDemoAction(
      createDemoStarterProject(),
      "analyze-readiness",
    );
    expect(project.stakeholderInputs).toHaveLength(4);
    expect(
      project.clarificationQuestions.map((question) => question.purpose),
    ).toEqual(
      expect.arrayContaining([
        "Problem challenge",
        "Scope",
        "Stakeholder input",
        "Contradiction",
      ]),
    );
    expect(() => runDemoAction(project, "generate-prd")).toThrow(
      "open intake questions",
    );
    const conflict = project.clarificationQuestions.find(
      (question) => question.purpose === "Contradiction",
    )!;
    const suggested = runDemoAction(project, "answer-clarification", {
      questionId: conflict.questionId,
      disposition: "Continue with assumption",
      response: "Assume the first stakeholder is correct until further review.",
    });
    expect(
      suggested.clarificationQuestions.find(
        (question) => question.questionId === conflict.questionId,
      )?.status,
    ).toBe("Open");
  });

  it("records named contributions, reopens a ready intake, and refuses incomplete waivers", () => {
    let project = runDemoAction(
      createDemoStarterProject(),
      "analyze-readiness",
    );
    for (const question of [...project.clarificationQuestions].filter(
      (question) => question.status === "Open",
    ))
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response:
          "The named accountable contributor confirms the documented scope.",
      });
    expect(project.workflowRuns.at(-1)?.state).toBe("READY_TO_GENERATE");
    const stakeholder = project.stakeholderInputs[0]!;
    expect(() =>
      saveStakeholderInput(project, {
        stakeholderId: stakeholder.stakeholderId,
        name: stakeholder.name,
        targetRole: stakeholder.targetRole,
        inputStatus: "Not required",
        response: "",
      }),
    ).toThrow();
    project = saveStakeholderInput(project, {
      stakeholderId: stakeholder.stakeholderId,
      name: stakeholder.name,
      targetRole: stakeholder.targetRole,
      inputStatus: "Pending",
      response: "",
    });
    expect(project.workflowRuns.at(-1)?.state).toBe("CLARIFICATION_REQUIRED");
    expect(project.intakeConsistency).toBeNull();
    expect(project.prd).toBeNull();
  });

  it("retains direct conflicting contributor positions for human resolution and invalidates changed input", async () => {
    let project = createDemoStarterProject();
    project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
    project = saveStakeholderInput(project, {
      name: "Business owner",
      targetRole: "Business Analyst",
      inputStatus: "Contributed",
      response: "We must retain application documents for 30 days.",
    });
    project = saveStakeholderInput(project, {
      name: "Control owner",
      targetRole: "Risk or Control Reviewer",
      inputStatus: "Contributed",
      response: "We must retain application documents for 90 days.",
    });
    const checked = await checkIntakeConsistency(project);
    expect(checked.workflowRuns.at(-1)?.state).toBe("CLARIFICATION_REQUIRED");
    expect(checked.intakeConsistency?.contradictions).toHaveLength(1);
    const question = checked.clarificationQuestions.at(-1)!;
    const resolved = runDemoAction(checked, "answer-clarification", {
      questionId: question.questionId,
      disposition: "Answered",
      response: "Both named owners confirm 90 days governs this release.",
    });
    const rechecked = await checkIntakeConsistency(resolved);
    expect(rechecked.workflowRuns.at(-1)?.state).toBe("READY_TO_GENERATE");
    expect(rechecked.intakeConsistency?.questionIds).toEqual([]);
    expect(rechecked.intakeConsistency?.fingerprint).toBe(
      intakeFingerprint(rechecked),
    );
    const owner = rechecked.stakeholderInputs[0]!;
    const updated = saveStakeholderInput(rechecked, {
      stakeholderId: owner.stakeholderId,
      name: owner.name,
      targetRole: owner.targetRole,
      inputStatus: "Contributed",
      response: "We must retain application documents for 60 days.",
    });
    expect(updated.intakeConsistency).toBeNull();
    expect(
      (await checkIntakeConsistency(updated)).intakeConsistency?.questionIds,
    ).toHaveLength(1);
  });

  it("does not mistake question identifiers in agreed answers for conflicting policy quantities", async () => {
    let project = createDemoStarterProject();
    project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
    project = saveStakeholderInput(project, {
      name: "Business owner",
      targetRole: "Business Analyst",
      inputStatus: "Contributed",
      response:
        "Use the source-backed Alta Digital position for cq-stakeholder-1, with the accountable owner retained in the decision record.",
    });
    project = saveStakeholderInput(project, {
      name: "Product owner",
      targetRole: "Product Owner",
      inputStatus: "Contributed",
      response:
        "Use the source-backed Alta Digital position for cq-stakeholder-2, with the accountable owner retained in the decision record.",
    });
    const checked = await checkIntakeConsistency(project);
    expect(checked.workflowRuns.at(-1)?.state).toBe("READY_TO_GENERATE");
    expect(checked.intakeConsistency?.contradictions).toEqual([]);
    expect(checked.clarificationQuestions).toEqual([]);
  });

  it("keeps provider-only conflict questions and refuses provider-claimed human answers", async () => {
    const project = createDemoStarterProject();
    project.metadata.demoMode = false;
    project.workflowRuns.at(-1)!.state = "READY_TO_GENERATE";
    const readiness = createDemoProject().readiness!;
    const question = readiness.clarificationQuestions[0]!;
    const checked = await checkIntakeConsistency(
      project,
      new MockModelProvider(() => ({
        ...readiness,
        contradictions: [],
        criticalBlockers: [],
        clarificationQuestions: [
          {
            ...question,
            questionId: "model-conflict-only",
            purpose: "Contradiction",
            status: "Answered",
          },
          {
            ...question,
            questionId: "model-gap-only",
            question: "Which users are in the release scope?",
            purpose: "Scope",
            status: "Answered",
          },
        ],
      })),
    );
    expect(checked.workflowRuns.at(-1)?.state).toBe("BLOCKED");
    expect(checked.clarificationQuestions).toHaveLength(2);
    expect(checked.intakeBlockers).toHaveLength(2);
    expect(
      checked.intakeBlockers.every((entry) => entry.status === "Open"),
    ).toBe(true);
    expect(
      checked.clarificationQuestions.every((entry) => entry.status === "Open"),
    ).toBe(true);
    expect(checked.clarificationAnswers).toEqual([]);
    expect(
      checked.clarificationQuestions.map((entry) => entry.purpose),
    ).toEqual(["Contradiction", "Scope"]);
  });

  it("keeps suggestions separate from human answers and rejects unsupported source-backed claims", async () => {
    const project = createDemoProject();
    const question = project.clarificationQuestions[0]!;
    const suggestion = await suggestClarificationAnswer(project, question);
    expect(suggestion.humanReviewRequired).toBe(true);
    expect(
      project.clarificationAnswers.some(
        (answer) => answer.questionId === question.questionId,
      ),
    ).toBe(false);
    project.metadata.demoMode = false;
    await expect(
      suggestClarificationAnswer(
        project,
        question,
        new MockModelProvider(() => ({
          suggestion: "Keep records for an invented seven-year policy.",
          basis: "Source-backed",
          rationale: "This claim has no valid supporting source reference.",
          referenceHandles: [],
        })),
      ),
    ).rejects.toMatchObject({
      providerCode: "MALFORMED_OUTPUT",
      usage: { outcome: "Failure" },
    });
  });

  it("stores feedback against an actual version and section without changing approval", () => {
    const original = createDemoProject();
    const version = original.prdVersions[0]!;
    const updated = recordDraftFeedback(original, {
      versionId: version.versionId,
      sectionId: version.snapshot.sections[0]!.sectionId,
      rating: "Needs improvement",
      comment: "Clarify the first-draft scope boundary.",
    });
    expect(updated.draftFeedback).toHaveLength(1);
    expect(updated.approvals).toEqual(original.approvals);
    expect(updated.prd).toEqual(original.prd);
    expect(() =>
      recordDraftFeedback(original, {
        versionId: "missing",
        rating: "Helpful",
      }),
    ).toThrow("existing draft version");
    expect(() =>
      recordDraftFeedback(original, {
        versionId: version.versionId,
        sectionId: "missing",
        rating: "Helpful",
      }),
    ).toThrow("does not belong");
  });

  it("derives section changes including exact text, requirement changes, and citation-only edits", () => {
    const previous = createDemoProject().prdVersions[0]!;
    const current = structuredClone(previous);
    current.version = "0.2";
    current.snapshot.sections[0]!.content =
      "A narrowed first release covers the supported digital channels.";
    current.snapshot.sections[1]!.sourceReferences = [];
    current.snapshot.requirements[0]!.requirementStatement =
      "The first release must support verified digital onboarding.";
    const changes = comparePrdVersions(previous, current);
    expect(
      changes.find(
        (change) =>
          change.sectionId === current.snapshot.sections[0]!.sectionId,
      ),
    ).toMatchObject({
      before: previous.snapshot.sections[0]!.content,
      after: current.snapshot.sections[0]!.content,
    });
    expect(
      changes.find(
        (change) =>
          change.sectionId === current.snapshot.sections[1]!.sectionId,
      )?.citationsChanged,
    ).toBe(true);
    expect(
      changes
        .flatMap((change) => change.requirementChanges)
        .some(
          (change) =>
            change.requirementId ===
              current.snapshot.requirements[0]!.requirementId &&
            change.before !== change.after,
        ),
    ).toBe(true);
    expect(comparePrdVersions(previous, previous)).toEqual([]);
  });

  it("shows canonical body and requirement metadata changes even when section text stays the same", () => {
    const previous = createDemoProject().prdVersions[0]!;
    const current = structuredClone(previous);
    current.snapshot.decisions[0]!.decision =
      "The accountable owner confirms the revised retention trigger.";
    current.snapshot.requirements[0]!.rationale =
      "The updated business objective requires the narrower release scope.";
    const changes = comparePrdVersions(previous, current);
    expect(
      changes.find((change) => change.sectionId === "canonical-decisions")
        ?.after,
    ).toContain(current.snapshot.decisions[0]!.decision);
    const requirement = changes
      .flatMap((change) => change.requirementChanges)
      .find(
        (change) =>
          change.requirementId ===
          current.snapshot.requirements[0]!.requirementId,
      )!;
    expect(requirement.after).toContain(
      current.snapshot.requirements[0]!.rationale,
    );
    expect(requirement.before).not.toBe(requirement.after);
  });

  it("rates every initial draft section without creating a final quality report or approving it", async () => {
    const initial = createDemoStarterProject();
    initial.metadata.demoMode = false;
    const provider = new MockModelProvider();
    let project = await runLiveModelAction(
      initial,
      "analyze-readiness",
      provider,
    );
    for (const question of project.clarificationQuestions.filter(
      (question) => question.status === "Open",
    )) {
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response:
          "The named contributor confirms the proposed release scope and evidence.",
      });
    }
    project = await runLiveModelAction(project, "generate-prd", provider);
    const visible = publicProject(project);
    expect(visible.draftSectionScores).toHaveLength(
      project.prd!.sections.length,
    );
    expect(
      visible.draftSectionScores.every(
        (score) =>
          score.criteria.length > 0 &&
          ["Very good", "Good", "To be improved"].includes(score.rating),
      ),
    ).toBe(true);
    expect(visible.qualityReport).toBeNull();
    expect(visible.prd?.status).toBe("Draft");
    expect(visible.prd?.approval).toBeNull();
    expect(visible.workflowRuns.at(-1)?.state).toBe("GENERATED");
    expect(visible.approvals).toEqual([]);
  });

  it("explains section scores and lowers them for missing content and invalid evidence", () => {
    const project = createDemoProject();
    const section = project.prd!.sections[0]!;
    const first = calculateSectionQuality(project, [])[0]!;
    section.content = "";
    section.status = "Empty";
    section.sourceReferences[0]!.chunkId = "fabricated-chunk";
    const result = calculateSectionQuality(project, [])[0]!;
    expect(result.scorePercent).toBeLessThan(first.scorePercent);
    expect(result.rating).toBe("To be improved");
    expect(
      result.criteria
        .filter((criterion) => !criterion.passed)
        .map((criterion) => criterion.label),
    ).toEqual(
      expect.arrayContaining([
        "Section content is complete",
        "Source evidence is present and valid",
      ]),
    );
  });
});
