import { createSpanishDemoBrd } from "@/fixtures/demo-brd-spanish";
import { addIntakeBlockers } from "@/lib/workflow/intake-blockers";
import { describe, expect, it, vi } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import {
  BBVA_ROLES,
  LEGACY_ROLES,
  canSignOffRequirements,
  canResolveReviewBlocker,
  participantRoleOptions,
} from "@/lib/bbva-roles";
import {
  CanonicalProjectSchema,
  ClarificationTargetRoleSchema,
} from "@/lib/schemas";
import { interfaceText } from "@/lib/ux/interface-copy";
import {
  stakeholderChecklist,
  stakeholderQuestion,
} from "@/lib/workflow/intake-discovery";
import { saveStakeholderInput } from "@/lib/workflow/intake-mutations";
import { runDemoAction } from "@/lib/workflow";
import { verifyDisplayTranslation } from "@/lib/ai/display-translation-policy";
import { readWorkspaceAsset } from "@/lib/ai/workspace-assets";
import { PROMPT_FILES } from "@/lib/ai/prompt-registry";
import { POST as approve } from "@/app/api/projects/[projectId]/approval/route";
import { getProject, persistProjectSnapshot } from "@/lib/db/projects";
vi.mock("@/lib/db/projects", () => ({
  getProject: vi.fn(),
  persistProjectSnapshot: vi.fn(),
  deleteProject: vi.fn(),
}));

function reviewable() {
  let project = createDemoProject();
  for (const action of [
    "analyze-readiness",
    "answer-clarification",
    "generate-prd",
    "run-validation",
    "run-review",
    "revise-prd",
  ] as const)
    project = runDemoAction(project, action);
  return project;
}

describe("BBVA role names and historical attribution", () => {
  it.each([...BBVA_ROLES, ...LEGACY_ROLES])(
    "keeps %s literal in EN / ES / EN without altering stored identifiers",
    (role) => {
      expect(ClarificationTargetRoleSchema.parse(role)).toBe(role);
      expect(
        ["en", "es", "en"].map((locale) =>
          interfaceText(locale as "en" | "es", role),
        ),
      ).toEqual([role, role, role]);
    },
  );
  it.each(BBVA_ROLES)(
    "persists participant %s and assigns their actual role to a focused question",
    (role) => {
      const before = createDemoStarterProject();
      const saved = saveStakeholderInput(before, {
        name: "Named participant",
        targetRole: role,
        inputStatus: "Pending",
        response: "",
      });
      const entry = saved.stakeholderInputs.find(
        (item) => item.name === "Named participant",
      )!;
      expect(entry.targetRole).toBe(role);
      for (const language of ["English", "Spanish"] as const) {
        const question = stakeholderQuestion(
          saved.metadata.projectId,
          entry,
          language,
        );
        expect(question.targetRole).toBe(role);
        expect(question.stakeholderId).toBe(entry.stakeholderId);
        expect(question.rationale).toContain(role);
        expect(question.status).toBe("Open");
      }
      expect(
        CanonicalProjectSchema.parse(JSON.parse(JSON.stringify(saved)))
          .stakeholderInputs,
      ).toEqual(saved.stakeholderInputs);
    },
  );
  it("offers current roles for new records and retains a saved legacy role without reassigning it", () => {
    const project = createDemoStarterProject();
    const entries = stakeholderChecklist(project);
    expect(entries).toHaveLength(4);
    expect(entries[0]!.name).toBe("App Owner");
    expect(entries[0]!.name).not.toBe(project.metadata.businessOwner);
    expect(entries[1]!.name).toBe(project.metadata.productOwner);
    expect(entries.map((entry) => entry.targetRole)).toEqual([
      "App Owner",
      "Product Owner",
      "Solutions Architect",
      "Risk Control Assurer",
    ]);
    project.stakeholderInputs = [
      {
        ...entries[0]!,
        targetRole: "Business Analyst",
        response: "Original Business Analyst answer",
        inputStatus: "Contributed",
      },
    ];
    const original = JSON.stringify(project);
    expect(stakeholderChecklist(project)).toEqual(project.stakeholderInputs);
    expect(participantRoleOptions()).not.toContain("Business Analyst");
    expect(participantRoleOptions("Business Analyst")).toContain(
      "Business Analyst",
    );
    expect(JSON.stringify(CanonicalProjectSchema.parse(project))).toBe(
      original,
    );
  });
  it("keeps coordination and specialist roles out of requirements sign-off and preserves legacy approvals", () => {
    for (const role of [
      "Scrum Master",
      "Secondary App Owner",
      "Tech Lead",
      "Engineering Partner",
      "QA Coach",
    ] as const) {
      expect(canSignOffRequirements(role)).toBe(false);
      expect(canResolveReviewBlocker(role)).toBe(false);
      expect(() =>
        runDemoAction(reviewable(), "approve-prd", {
          actorRole: role,
          actorDisplayName: "Named contributor",
        }),
      ).toThrow(/role cannot approve/);
    }
    for (const role of [
      "App Owner",
      "Product Owner",
      ...LEGACY_ROLES,
    ] as const) {
      const approved = runDemoAction(reviewable(), "approve-prd", {
        actorRole: role,
      });
      expect(approved.prd!.approval!.persona).toBe(role);
      expect(CanonicalProjectSchema.parse(approved).prd!.approval).toEqual(
        approved.prd!.approval,
      );
    }
  });
  it("rejects explicit Scrum Master approval at the API and records the selected App Owner role", async () => {
    const project = reviewable();
    vi.mocked(getProject).mockResolvedValue(project);
    vi.mocked(persistProjectSnapshot).mockImplementation(async (p) => p);
    vi.mocked(persistProjectSnapshot).mockClear();
    const request = (actorRole: string) =>
      new Request("http://localhost/api/projects/demo/approval", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
        },
        body: JSON.stringify({
          confirmed: true,
          version: project.prd!.version,
          actorRole,
          actorDisplayName: "Named reviewer",
        }),
      });
    const context = {
      params: Promise.resolve({ projectId: project.metadata.projectId }),
    };
    expect((await approve(request("Scrum Master"), context)).status).toBe(403);
    expect(persistProjectSnapshot).not.toHaveBeenCalled();
    expect((await approve(request("App Owner"), context)).status).toBe(200);
    expect(
      vi.mocked(persistProjectSnapshot).mock.calls[0]![0].prd!.approval!
        .persona,
    ).toBe("App Owner");
  });
  it("uses current roles for new fallback blockers and preserves a linked historic assignment", () => {
    const project = createDemoStarterProject();
    project.clarificationQuestions = [];
    const descriptions = [
      "Confirm privacy retention decision",
      "Confirm architecture integration boundary",
      "Confirm business pricing rule",
    ];
    addIntakeBlockers(project, descriptions, "Consistency", []);
    expect(project.intakeBlockers.map((item) => item.targetRole)).toEqual([
      "Risk Control Assurer",
      "Solutions Architect",
      "Product Owner",
    ]);
    const historic = {
      ...createDemoProject().clarificationQuestions[0]!,
      targetRole: "Business Analyst" as const,
    };
    addIntakeBlockers(
      project,
      ["Historic business decision"],
      "Consistency",
      [historic],
      new Map([["Historic business decision", historic]]),
    );
    expect(project.intakeBlockers.at(-1)!.targetRole).toBe("Business Analyst");
  });
  it("keeps the current role names in fresh English and Spanish example documents", () => {
    const english = createDemoProject().prd!;
    const spanish = createSpanishDemoBrd();
    expect(english.stakeholders.map((item) => item.role)).toEqual([
      "Product Owner",
      "Solutions Architect",
    ]);
    expect(spanish.stakeholders.map((item) => item.role)).toEqual([
      "Product Owner",
      "Solutions Architect",
    ]);
    for (const doc of [english, spanish]) {
      expect(doc.sections[0]!.content).toContain("Product Owner: Laura Ortega");
      expect(
        doc.openQuestions.find(
          (item) => item.openQuestionId === "oq-performance",
        )!.owner,
      ).toBe("Solutions Architect");
    }
  });
  it("protects role proper names during display translation", () => {
    expect(() =>
      verifyDisplayTranslation(
        "Product Owner asks App Owner about R01.",
        "Product Owner pregunta a App Owner sobre R01.",
      ),
    ).not.toThrow();
    expect(() =>
      verifyDisplayTranslation(
        "Product Owner asks App Owner.",
        "Responsable de producto pregunta al responsable de aplicación.",
      ),
    ).toThrow("TRANSLATION_INVALID");
  });
  it("uses versioned terminology and accountability instructions for all new AI narrative", async () => {
    for (const path of [
      ...Object.values(PROMPT_FILES).filter((p) => !p.includes("jira")),
      "prompts/clarification-suggestion-v5.md",
      "prompts/clarification-batch-v3.md",
      "prompts/intake-consistency-v5.md",
      "prompts/readiness-semantic-repair-v3.md",
    ]) {
      const prompt = await readWorkspaceAsset(path);
      for (const role of BBVA_ROLES) expect(prompt).toContain(role);
      expect(prompt).toContain(
        "Never translate or rewrite literal source quotations",
      );
      expect(prompt).toContain("Scrum Master coordinates");
    }
    expect(await readWorkspaceAsset("prompts/readiness-v5.md")).toContain(
      "exactly one of `Business Analyst`",
    );
  });
});
