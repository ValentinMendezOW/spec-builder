import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { SetDocumentLanguagePayloadSchema } from "@/lib/api/intake-payloads";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { setDocumentLanguage } from "@/lib/workflow/document-language";
import {
  INTAKE_LANGUAGE_BINDING_KIND,
  hasCurrentIntakeDraftOverride,
  intakeBlockerFingerprint,
  intakeDraftAllowed,
  recordIntakeDraftOverride,
  refreshIntakeBlockers,
  resolveIntakeBlocker,
  updateIntakeBlockerState,
} from "@/lib/workflow/intake-blockers";
import { runDemoAction } from "@/lib/workflow/run-demo-action";

function resolution(project: CanonicalProject, index = 0) {
  return {
    blockerId: project.intakeBlockers[index]!.blockerId,
    inputFingerprint: intakeBlockerFingerprint(project),
    response: "The accountable owner confirms this release decision.",
    evidence:
      "The owner reviewed the source contract and confirms this decision in the human record.",
    confirmed: true,
    actorId: "named-control-owner",
    actorDisplayName: "Mariana López, control owner",
  };
}

function withDecisions(): CanonicalProject {
  const readiness = createDemoProject().readiness!;
  readiness.criticalBlockers = [
    "Confirm the retention owner and trigger.",
    "Confirm the archive failure behavior.",
  ];
  readiness.clarificationQuestions = [];
  let project = runDemoAction(createDemoStarterProject(), "analyze-readiness", {
    readiness,
  });
  const blockerQuestions = new Set(
    project.intakeBlockers.map((entry) => entry.questionId),
  );
  for (const question of project.clarificationQuestions) {
    if (
      question.status === "Open" &&
      !blockerQuestions.has(question.questionId)
    )
      project = runDemoAction(project, "answer-clarification", {
        questionId: question.questionId,
        disposition: "Answered",
        response:
          "The accountable human contributor confirms the documented release boundaries.",
        actorDisplayName: "Named contributor",
      });
  }
  project = resolveIntakeBlocker(project, resolution(project));
  recordIntakeDraftOverride(
    project,
    "Draft for review with the remaining listed intake decision visibly unresolved.",
    "named-owner",
    "Named Product Owner",
    project.metadata.updatedAt,
  );
  updateIntakeBlockerState(project, "named-owner", "corr-draft-permission");
  return project;
}

function bindings(project: CanonicalProject) {
  return project.auditEvents.filter(
    (event) => event.metadata.kind === INTAKE_LANGUAGE_BINDING_KIND,
  );
}

describe("server document-language settings and human-decision carry-forward", () => {
  it("validates only language and actor inputs and makes an unchanged language idempotent", () => {
    expect(
      SetDocumentLanguagePayloadSchema.safeParse({ outputLanguage: "French" })
        .success,
    ).toBe(false);
    expect(
      SetDocumentLanguagePayloadSchema.safeParse({
        outputLanguage: "Spanish",
        scopeNotes: "Unapproved scope edit",
      }).success,
    ).toBe(false);
    const initial = withDecisions();
    const before = structuredClone(initial);
    const unchanged = setDocumentLanguage(initial, {
      outputLanguage: "English",
    });
    expect(unchanged).toEqual(before);
    const spanish = setDocumentLanguage(initial, { outputLanguage: "Spanish" });
    const repeated = setDocumentLanguage(spanish, {
      outputLanguage: "Spanish",
    });
    expect(repeated).toEqual(spanish);
    expect(bindings(repeated)).toHaveLength(1);
    expect(initial).toEqual(before);
  });

  it("records a canonical language-only binding without clearing readiness, evidence, answers, decisions or model provenance", () => {
    const initial = withDecisions();
    const before = structuredClone(initial);
    const previousFingerprint = intakeBlockerFingerprint(initial);
    const spanish = setDocumentLanguage(
      initial,
      { outputLanguage: "Spanish", actorDisplayName: "Laura Ortega" },
      "corr-language-setting",
    );
    expect(CanonicalProjectSchema.safeParse(spanish).success).toBe(true);
    expect(spanish.metadata).toEqual({
      ...initial.metadata,
      outputLanguage: "Spanish",
      updatedAt: expect.any(String),
    });
    expect(spanish.auditEvents.at(-1)).toMatchObject({
      projectId: initial.metadata.projectId,
      runId: initial.workflowRuns.at(-1)!.runId,
      previousState: initial.workflowRuns.at(-1)!.state,
      newState: initial.workflowRuns.at(-1)!.state,
      actorType: "Human",
      actorId: "local-user",
      relatedArtifactVersion: null,
      modelCallId: null,
      correlationId: "corr-language-setting",
      metadata: {
        kind: INTAKE_LANGUAGE_BINDING_KIND,
        previousLanguage: "English",
        outputLanguage: "Spanish",
        previousIntakeBlockerFingerprint: previousFingerprint,
        intakeBlockerFingerprint: intakeBlockerFingerprint(spanish),
        actorDisplayName: "Laura Ortega",
      },
    });
    expect(spanish.sources).toEqual(before.sources);
    expect(spanish.readiness).toEqual(before.readiness);
    expect(spanish.clarificationQuestions).toEqual(
      before.clarificationQuestions,
    );
    expect(spanish.clarificationAnswers).toEqual(before.clarificationAnswers);
    expect(spanish.stakeholderInputs).toEqual(before.stakeholderInputs);
    expect(spanish.modelUsage).toEqual(before.modelUsage);
    expect(spanish.approvals).toEqual(before.approvals);
    expect(spanish.workflowRuns).toEqual(before.workflowRuns);
    expect(initial).toEqual(before);
  });

  it("retains exact resolution and draft-override records through repeated EN/ES changes and refreshes", () => {
    const initial = withDecisions();
    const decisions = structuredClone(
      initial.intakeBlockers.map((entry) => entry.resolutions),
    );
    const override = structuredClone(initial.intakeDraftOverride);
    let current = initial;
    for (const outputLanguage of ["Spanish", "English", "Spanish"] as const) {
      current = setDocumentLanguage(current, { outputLanguage });
      refreshIntakeBlockers(current);
      expect(current.intakeBlockers.map((entry) => entry.status)).toEqual([
        "Resolved",
        "Open",
      ]);
      expect(current.intakeBlockers.map((entry) => entry.resolutions)).toEqual(
        decisions,
      );
      expect(current.intakeDraftOverride).toEqual(override);
      expect(hasCurrentIntakeDraftOverride(current)).toBe(true);
      expect(intakeDraftAllowed(current)).toBe(true);
      expect(
        current.intakeBlockers.every(
          (entry) =>
            entry.inputFingerprint === intakeBlockerFingerprint(current),
        ),
      ).toBe(true);
    }
    expect(bindings(current)).toHaveLength(3);
    expect(current.approvals).toEqual([]);
  });

  it.each([
    [
      "scope",
      (project: CanonicalProject) => {
        project.metadata.scopeNotes += " Changed release scope.";
      },
    ],
    [
      "source",
      (project: CanonicalProject) => {
        project.sources[0]!.chunks[0]!.text += " Changed source evidence.";
      },
    ],
    [
      "ordinary answer",
      (project: CanonicalProject) => {
        project.clarificationAnswers.find(
          (answer) =>
            !project.intakeBlockers.some(
              (blocker) => blocker.questionId === answer.questionId,
            ),
        )!.response += " Changed contributor decision.";
      },
    ],
    [
      "stakeholder",
      (project: CanonicalProject) => {
        project.stakeholderInputs[0]!.response +=
          " Changed stakeholder position.";
      },
    ],
  ] as const)(
    "still invalidates prior decisions after a later %s change",
    (_name, mutate) => {
      const spanish = setDocumentLanguage(withDecisions(), {
        outputLanguage: "Spanish",
      });
      const decisions = structuredClone(spanish.intakeBlockers[0]!.resolutions);
      mutate(spanish);
      expect(hasCurrentIntakeDraftOverride(spanish)).toBe(false);
      updateIntakeBlockerState(spanish, "named-owner", "corr-changed-evidence");
      expect(spanish.intakeBlockers[0]!.status).toBe("Open");
      expect(spanish.intakeBlockers[0]!.resolutions).toEqual(decisions);
      expect(spanish.intakeDraftOverride).toBeNull();
      expect(intakeDraftAllowed(spanish)).toBe(false);
      expect(spanish.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    },
  );

  it("does not revive decisions invalidated by a substantive edit before the language change", () => {
    const initial = withDecisions();
    const history = structuredClone(initial.intakeBlockers[0]!.resolutions);
    initial.metadata.scopeNotes +=
      " Changed release scope before choosing Spanish.";
    const spanish = setDocumentLanguage(initial, { outputLanguage: "Spanish" });
    expect(spanish.intakeBlockers[0]!.status).toBe("Open");
    expect(spanish.intakeBlockers[0]!.resolutions).toEqual(history);
    expect(spanish.intakeDraftOverride).toBeNull();
    expect(intakeDraftAllowed(spanish)).toBe(false);
  });

  it("rejects stale newly submitted resolution forms despite accepting the historical decision binding", () => {
    const initial = withDecisions();
    const stale = resolution(initial, 1);
    const spanish = setDocumentLanguage(initial, { outputLanguage: "Spanish" });
    expect(intakeDraftAllowed(spanish)).toBe(true);
    expect(() => resolveIntakeBlocker(spanish, stale)).toThrow(
      "evidence changed",
    );
    const current = resolveIntakeBlocker(spanish, resolution(spanish, 1));
    expect(current.intakeBlockers[1]!.status).toBe("Resolved");
    expect(
      current.intakeBlockers[1]!.resolutions.at(-1)!.inputFingerprint,
    ).toBe(intakeBlockerFingerprint(spanish));
  });

  it.each([
    "run",
    "project",
    "fingerprint",
    "actor",
    "language",
    "time",
  ] as const)("rejects a language binding with an invalid %s", (part) => {
    const spanish = setDocumentLanguage(withDecisions(), {
      outputLanguage: "Spanish",
    });
    const event = bindings(spanish)[0]!;
    if (part === "run") event.runId = "foreign-run";
    if (part === "project") event.projectId = "foreign-project";
    if (part === "fingerprint")
      event.metadata.intakeBlockerFingerprint = "f".repeat(64);
    if (part === "actor") event.actorType = "Model";
    if (part === "language") event.metadata.previousLanguage = "Spanish";
    if (part === "time") event.timestamp = "2020-01-01T00:00:00.000Z";
    refreshIntakeBlockers(spanish);
    expect(spanish.intakeBlockers[0]!.status).toBe("Open");
    expect(spanish.intakeDraftOverride).toBeNull();
    expect(intakeDraftAllowed(spanish)).toBe(false);
  });

  it("requires a server binding, rather than accepting a direct metadata-only language edit", () => {
    const changed = withDecisions();
    changed.metadata.outputLanguage = "Spanish";
    refreshIntakeBlockers(changed);
    expect(changed.intakeBlockers[0]!.status).toBe("Open");
    expect(changed.intakeDraftOverride).toBeNull();
  });

  it.each(["Draft", "Approved"] as const)(
    "rejects language changes to a saved %s BRD without changing any historical object",
    (status) => {
      const saved = createDemoProject();
      saved.prd!.status = status;
      const before = structuredClone(saved);
      expect(() =>
        setDocumentLanguage(saved, { outputLanguage: "Spanish" }),
      ).toThrow("Start a new BRD version");
      expect(saved).toEqual(before);
    },
  );

  it.each([
    "GENERATING",
    "REVISING",
    "MODEL_REVIEW",
    "DETERMINISTIC_VALIDATION",
  ] as const)("rejects language changes while %s is active", (state) => {
    const busy = createDemoStarterProject();
    busy.workflowRuns.at(-1)!.state = state;
    const before = structuredClone(busy);
    expect(() =>
      setDocumentLanguage(busy, { outputLanguage: "Spanish" }),
    ).toThrow("active operation");
    expect(busy).toEqual(before);
  });
});
