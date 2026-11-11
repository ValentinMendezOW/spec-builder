import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { MockModelProvider } from "@/lib/ai";
import { checkIntakeConsistency } from "@/lib/ai/intake-consistency";
import { publicProject } from "@/lib/api/project-service";
import { ResolveIntakeBlockerPayloadSchema } from "@/lib/api/intake-payloads";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { evaluatePrdApproval } from "@/lib/workflow/approval-policy";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import { intakeReconciliationFindings } from "@/lib/validation/intake-reconciliation";
import { validateCanonicalProject } from "@/lib/validation/deterministic-validator";
import { WorkspaceStateSchema } from "@/lib/ux/workspace-schema";
import {
  hasCurrentIntakeDraftOverride,
  intakeDraftAllowed,
  recordIntakeDraftOverride,
  refreshIntakeBlockers,
  addIntakeBlockers,
  resolveIntakeBlocker,
  updateIntakeBlockerState,
} from "@/lib/workflow/intake-blockers";
import { saveStakeholderInput } from "@/lib/workflow/intake-mutations";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { startNewVersion } from "@/lib/workflow/start-new-version";

function analyzed(
  descriptions = [
    "Confirm the retention owner and trigger.",
    "Confirm the archive failure behavior.",
  ],
): CanonicalProject {
  const starter = createDemoStarterProject();
  const readiness = createDemoProject().readiness!;
  readiness.criticalBlockers = descriptions;
  readiness.contradictions = [];
  // Critical strings must create their own questions even if the model only asks High questions.
  readiness.clarificationQuestions = readiness.clarificationQuestions.map(
    (question) => ({
      ...question,
      priority: "High",
      status: "Answered",
    }),
  );
  return runDemoAction(starter, "analyze-readiness", { readiness });
}
function finishOrdinary(raw: CanonicalProject): CanonicalProject {
  let project = raw;
  const blockerQuestions = new Set(
    project.intakeBlockers.map((entry) => entry.questionId),
  );
  for (const question of project.clarificationQuestions.filter(
    (entry) =>
      entry.status === "Open" && !blockerQuestions.has(entry.questionId),
  ))
    project = runDemoAction(project, "answer-clarification", {
      questionId: question.questionId,
      disposition: "Answered",
      response:
        "The accountable human contributor confirms the documented release boundaries.",
      actorDisplayName: "Named contributor",
    });
  return project;
}
function resolution(project: CanonicalProject, index = 0) {
  const blocker = project.intakeBlockers[index]!;
  return {
    blockerId: blocker.blockerId,
    inputFingerprint: blocker.inputFingerprint,
    response:
      "The accountable owner confirms the stated decision for this release.",
    evidence:
      "The owner reviewed the source contract and confirms the release decision in this human record.",
    confirmed: true as const,
    actorId: "named-control-owner",
    actorDisplayName: "Mariana López, control owner",
  };
}
function draftingOverride(raw: CanonicalProject): CanonicalProject {
  const project = structuredClone(raw);
  recordIntakeDraftOverride(
    project,
    "Draft for review while the listed intake decisions remain visibly unresolved.",
    "named-owner",
    "Named Product Owner",
    new Date().toISOString(),
  );
  updateIntakeBlockerState(project, "named-owner", "corr-draft-permission");
  return project;
}

describe("specific human intake blocker decisions", () => {
  it("assigns stable server IDs, dedicated Critical questions and role ownership without trusting model status", () => {
    const first = analyzed();
    const repeated = analyzed([
      " Confirm the retention owner and trigger. ",
      "Confirm the archive failure behavior.",
      "Confirm the retention owner and trigger.",
    ]);
    expect(first.intakeBlockers).toHaveLength(2);
    expect(repeated.intakeBlockers.map((entry) => entry.blockerId)).toEqual(
      first.intakeBlockers.map((entry) => entry.blockerId),
    );
    for (const blocker of first.intakeBlockers) {
      expect(blocker.status).toBe("Open");
      expect(blocker.resolutions).toEqual([]);
      expect(
        first.clarificationQuestions.find(
          (entry) => entry.questionId === blocker.questionId,
        ),
      ).toMatchObject({
        priority: "Critical",
        status: "Open",
        targetRole: blocker.targetRole,
      });
    }
    expect(first.intakeBlockers[0]!.targetRole).toBe("Risk Control Assurer");
    const repeatedConsistency = structuredClone(first);
    addIntakeBlockers(
      repeatedConsistency,
      [first.intakeBlockers[0]!.description],
      "Consistency",
    );
    expect(repeatedConsistency.intakeBlockers).toEqual(first.intakeBlockers);
    expect(
      first.clarificationQuestions
        .filter((entry) => !entry.questionId.startsWith("cq-intake-blocker-"))
        .every((entry) => entry.status === "Open"),
    ).toBe(true);
    const anotherRun = createDemoStarterProject();
    anotherRun.workflowRuns.at(-1)!.runId = "another-intake-run";
    const separate = runDemoAction(anotherRun, "analyze-readiness", {
      readiness: first.readiness!,
    });
    expect(separate.intakeBlockers[0]!.blockerId).not.toBe(
      first.intakeBlockers[0]!.blockerId,
    );
  });

  it("keeps unlinked blockers open after all ordinary or unrelated Critical questions are answered", () => {
    let project = analyzed();
    project.clarificationQuestions[0]!.priority = "Critical";
    project = finishOrdinary(project);
    expect(project.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    expect(
      project.intakeBlockers.every((entry) => entry.status === "Open"),
    ).toBe(true);
    expect(
      project.clarificationQuestions.filter((entry) => entry.status === "Open"),
    ).toHaveLength(2);
    expect(() => runDemoAction(project, "generate-prd")).toThrow(
      "open intake questions",
    );
  });

  it.each([
    "Answered",
    "Continue with assumption",
    "Deferred",
    "Not applicable",
  ] as const)(
    "ordinary %s answer does not resolve its linked blocker",
    (disposition) => {
      const initial = finishOrdinary(
        analyzed(["Confirm the critical source decision."]),
      );
      const project = runDemoAction(initial, "answer-clarification", {
        questionId: initial.intakeBlockers[0]!.questionId,
        disposition,
        response:
          "A human response alone still needs a blocker-specific evidence decision.",
      });
      expect(project.intakeBlockers[0]!.status).toBe("Open");
      expect(project.intakeBlockers[0]!.resolutions).toEqual([]);
      expect(project.clarificationQuestions.at(-1)!.status).toBe("Open");
      expect(project.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    },
  );

  it("records each human resolution independently and only enables an unapproved draft after every decision is complete", () => {
    const initial = finishOrdinary(analyzed());
    const before = JSON.stringify(initial);
    let project = resolveIntakeBlocker(initial, resolution(initial));
    expect(project.intakeBlockers.map((entry) => entry.status)).toEqual([
      "Resolved",
      "Open",
    ]);
    expect(project.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    expect(project.intakeBlockers[0]!.resolutions[0]).toMatchObject({
      actorId: "named-control-owner",
      actorDisplayName: "Mariana López, control owner",
    });
    expect(
      project.clarificationAnswers.find(
        (entry) => entry.questionId === project.intakeBlockers[0]!.questionId,
      ),
    ).toMatchObject({
      disposition: "Answered",
      answeredBy: "Mariana López, control owner",
    });
    project = resolveIntakeBlocker(project, resolution(project, 1));
    expect(project.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
    expect(intakeDraftAllowed(project)).toBe(true);
    expect(project.readiness!.criticalBlockers).toEqual(
      initial.readiness!.criticalBlockers,
    );
    expect(project.approvals).toEqual([]);
    expect(project.sources).toEqual(initial.sources);
    expect(JSON.stringify(initial)).toBe(before);
    const draft = runDemoAction(project, "generate-prd");
    expect(draft.prd).toMatchObject({ status: "Draft", approval: null });
    expect(draft.approvals).toEqual([]);
    expect(evaluateCanonicalExportApproval(draft).allowed).toBe(false);
    const decisionEvent = project.auditEvents.find(
      (event) => event.metadata.resolutionId,
    );
    expect(JSON.stringify(decisionEvent)).not.toContain(
      resolution(initial).evidence,
    );
    expect(JSON.stringify(decisionEvent)).not.toContain(
      resolution(initial).response,
    );
  });

  it("requires a deliberate confirmation and evidence, rejects cross-project IDs and stale forms", () => {
    const project = finishOrdinary(analyzed());
    const input = resolution(project);
    for (const invalid of [
      { ...input, confirmed: false },
      { ...input, evidence: " " },
      { ...input, response: "short" },
      { ...input, actorType: "Model" },
    ])
      expect(ResolveIntakeBlockerPayloadSchema.safeParse(invalid).success).toBe(
        false,
      );
    expect(() =>
      resolveIntakeBlocker(project, { ...input, blockerId: "foreign-blocker" }),
    ).toThrow("existing open intake blocker");
    const edited = structuredClone(project);
    edited.metadata.scopeNotes =
      "The human owner narrowed the current release scope.";
    expect(() => resolveIntakeBlocker(edited, input)).toThrow(
      "evidence changed",
    );
    expect(
      project.intakeBlockers.every((entry) => entry.status === "Open"),
    ).toBe(true);
  });

  it("accepts only literal currently selected source evidence with exact metadata", () => {
    const project = finishOrdinary(analyzed());
    const source = project.sources[0]!;
    const chunk = source.chunks[0]!;
    const reference = {
      documentId: source.documentId,
      chunkId: chunk.chunkId,
      pageNumber: chunk.pageNumber,
      sectionHeading: chunk.sectionHeading,
      shortEvidenceSnippet: chunk.text.slice(0, 200),
      sourceAuthority: source.authority,
    };
    const accepted = resolveIntakeBlocker(project, {
      ...resolution(project),
      sourceReferences: [reference],
    });
    expect(
      accepted.intakeBlockers[0]!.resolutions[0]!.sourceReferences,
    ).toEqual([reference]);
    for (const invalid of [
      {
        ...reference,
        shortEvidenceSnippet:
          "A plausible paraphrase that is absent from the source.",
      },
      { ...reference, chunkId: "invented-chunk" },
      { ...reference, sectionHeading: "Invented section" },
      { ...reference, sourceAuthority: "Unverified" },
    ])
      expect(() =>
        resolveIntakeBlocker(project, {
          ...resolution(project),
          sourceReferences: [invalid],
        }),
      ).toThrow();
    const excluded = structuredClone(project);
    excluded.sources[0]!.included = false;
    refreshIntakeBlockers(excluded);
    expect(() =>
      resolveIntakeBlocker(excluded, {
        ...resolution(excluded),
        sourceReferences: [reference],
      }),
    ).toThrow("exact passage");
  });

  it("reopens decisions when the underlying scope, sources, contributor positions or ordinary answers change, retaining immutable history", () => {
    let resolved = finishOrdinary(
      analyzed(["Confirm the retention owner and trigger."]),
    );
    resolved = resolveIntakeBlocker(resolved, resolution(resolved));
    const history = structuredClone(resolved.intakeBlockers[0]!.resolutions);
    const mutations: ((project: CanonicalProject) => void)[] = [
      (project) => {
        project.metadata.scopeNotes = "Changed human release scope.";
      },
      (project) => {
        project.sources[0]!.chunks[0]!.text += " Changed source policy.";
      },
      (project) => {
        project.stakeholderInputs[0]!.response =
          "The contributor changed the policy position.";
      },
      (project) => {
        project.clarificationAnswers[0]!.response =
          "The human changed the ordinary discovery answer.";
      },
    ];
    for (const mutate of mutations) {
      const changed = structuredClone(resolved);
      mutate(changed);
      updateIntakeBlockerState(changed, "named-owner", "corr-changed-input");
      expect(changed.intakeBlockers[0]!.status).toBe("Open");
      expect(changed.intakeBlockers[0]!.resolutions).toEqual(history);
      expect(changed.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    }
    const timestampOnly = structuredClone(resolved);
    timestampOnly.metadata.updatedAt = new Date().toISOString();
    refreshIntakeBlockers(timestampOnly);
    expect(timestampOnly.intakeBlockers[0]!.status).toBe("Resolved");
    const stakeholder = resolved.stakeholderInputs[0]!;
    const saved = saveStakeholderInput(resolved, {
      stakeholderId: stakeholder.stakeholderId,
      name: stakeholder.name,
      targetRole: stakeholder.targetRole,
      inputStatus: "Contributed",
      response: "The contributor changed the source policy decision.",
    });
    expect(saved.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    expect(saved.intakeBlockers[0]!.resolutions).toEqual(history);
  });

  it("retains draft-only authorization and Open statuses without bypassing ordinary questions, final approval or exports", async () => {
    const initial = analyzed();
    const premature = draftingOverride(initial);
    expect(intakeDraftAllowed(premature)).toBe(false);
    let project = draftingOverride(finishOrdinary(initial));
    expect(project.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
    expect(hasCurrentIntakeDraftOverride(project)).toBe(true);
    expect(
      project.intakeBlockers.every((entry) => entry.status === "Open"),
    ).toBe(true);
    project = await checkIntakeConsistency(project);
    const draft = runDemoAction(project, "generate-prd");
    expect(draft.intakeBlockers.every((entry) => entry.status === "Open")).toBe(
      true,
    );
    expect(draft.prd).toMatchObject({ status: "Draft", approval: null });
    expect(evaluatePrdApproval(draft)).toMatchObject({
      allowed: false,
      reasons: expect.arrayContaining([
        expect.stringContaining("Critical intake blocker"),
      ]),
    });
    expect(evaluateCanonicalExportApproval(draft).allowed).toBe(false);
    const postDraft = resolveIntakeBlocker(draft, resolution(draft));
    expect(postDraft.prd!.version).toBe("0.2");
    expect(postDraft.qualityReport).toBeNull();
    expect(postDraft.reviewFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: "Intake decision reconciliation",
          status: "Open",
          severity: "Critical",
        }),
      ]),
    );
    expect(evaluateCanonicalExportApproval(postDraft).allowed).toBe(false);
    const changed = structuredClone(project);
    changed.metadata.outputLanguage = "Spanish";
    updateIntakeBlockerState(changed, "owner", "corr-scope");
    expect(changed.intakeDraftOverride).toBeNull();
    expect(changed.workflowRuns.at(-1)!.state).toBe("BLOCKED");
  });

  it("materializes legacy string-only blockers on a clone without rewriting historical snapshots", () => {
    const legacy = createDemoStarterProject();
    legacy.readiness = createDemoProject().readiness;
    legacy.readiness!.criticalBlockers = [
      "An explicit source owner decision is still missing.",
    ];
    legacy.readiness!.clarificationQuestions = [];
    legacy.clarificationQuestions = [];
    legacy.workflowRuns.at(-1)!.state = "BLOCKED";
    const input = JSON.parse(JSON.stringify(legacy));
    delete input.intakeBlockers;
    delete input.intakeDraftOverride;
    const parsed = CanonicalProjectSchema.parse(input);
    expect(parsed.intakeBlockers).toEqual([]);
    expect(parsed.intakeDraftOverride).toBeNull();
    const before = JSON.stringify(parsed);
    const visible = publicProject(parsed);
    expect(visible.intakeBlockers).toHaveLength(1);
    expect(visible.clarificationQuestions[0]!.status).toBe("Open");
    expect(JSON.stringify(parsed)).toBe(before);
    const resolved = resolveIntakeBlocker(parsed, resolution(visible));
    expect(resolved.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
  });

  it("retains the exact blocker decision and permission context in version archives and resets only active intake", () => {
    const initial = draftingOverride(finishOrdinary(analyzed()));
    const draft = runDemoAction(initial, "generate-prd");
    const before = JSON.stringify(draft);
    const fresh = startNewVersion(draft, {
      reason:
        "The human owner is resolving open decisions in a new review cycle.",
      scopeNotes: "Resolve the explicit prior release gaps.",
      outputLanguage: "Spanish",
    });
    expect(fresh.intakeArchives[0]!.intakeBlockers).toEqual(
      draft.intakeBlockers,
    );
    expect(fresh.intakeArchives[0]!.intakeDraftOverride).toEqual(
      draft.intakeDraftOverride,
    );
    expect(fresh.intakeArchives[0]!.clarificationAnswers).toEqual(
      draft.clarificationAnswers,
    );
    expect(fresh.intakeArchives[0]!.sources).toEqual(draft.sources);
    expect(fresh.prdVersions).toEqual(draft.prdVersions);
    expect(fresh.approvals).toEqual(draft.approvals);
    expect(fresh.intakeBlockers).toEqual([]);
    expect(fresh.intakeDraftOverride).toBeNull();
    expect(JSON.stringify(draft)).toBe(before);
  });

  it("creates server-linked critical consistency blockers without allowing a provider to close them", async () => {
    const project = finishOrdinary(analyzed([]));
    project.metadata.demoMode = false;
    const readiness = createDemoProject().readiness!;
    const reviewed = await checkIntakeConsistency(
      project,
      new MockModelProvider(() => ({
        ...readiness,
        criticalBlockers: [
          "The archive ownership decision conflicts with contributor input.",
        ],
        contradictions: [],
        clarificationQuestions: [],
      })),
    );
    expect(reviewed.workflowRuns.at(-1)!.state).toBe("BLOCKED");
    expect(reviewed.intakeBlockers[0]).toMatchObject({
      origin: "Consistency",
      status: "Open",
      resolutions: [],
    });
    expect(reviewed.intakeConsistency!.questionIds).toContain(
      reviewed.intakeBlockers[0]!.questionId,
    );
    const resolved = resolveIntakeBlocker(reviewed, resolution(reviewed));
    expect(resolved.workflowRuns.at(-1)!.state).toBe("READY_TO_GENERATE");
    expect(resolved.intakeConsistency).toBeNull();
    expect(resolved.modelUsage).toEqual(reviewed.modelUsage);
    expect(resolved.approvals).toEqual([]);
  });

  it("keeps first-draft prose and old snapshots immutable while recording human closure and requiring a fresh exact-version reconciliation", () => {
    const draft = runDemoAction(
      draftingOverride(
        finishOrdinary(analyzed(["Confirm the archive failure decision."])),
      ),
      "generate-prd",
    );
    draft.workflowRuns.at(-1)!.state = "HUMAN_REVIEW";
    draft.qualityReport = createDemoProject().qualityReport;
    const before = JSON.stringify(draft);
    const updated = resolveIntakeBlocker(draft, resolution(draft));
    expect(updated.prd!.version).toBe("0.2");
    expect(updated.workflowRuns.at(-1)!.state).toBe("GENERATED");
    expect(updated.qualityReport).toBeNull();
    expect(updated.intakeBlockers[0]!.status).toBe("Resolved");
    expect(updated.intakeBlockers[0]!.resolutions[0]!.artifactVersion).toBe(
      "0.1",
    );
    expect(updated.prd!.sections).toEqual(draft.prd!.sections);
    expect(
      updated.prd!.requirements.map((entry) => entry.requirementStatement),
    ).toEqual(
      draft.prd!.requirements.map((entry) => entry.requirementStatement),
    );
    expect(updated.prdVersions.slice(0, draft.prdVersions.length)).toEqual(
      draft.prdVersions,
    );
    expect(updated.prdVersions.at(-1)).toMatchObject({
      version: "0.2",
      actor: "Mariana López, control owner",
      previousVersionId: draft.prdVersions.at(-1)!.versionId,
    });
    expect(updated.prdVersions.at(-1)!.snapshot).toEqual(updated.prd);
    const [finding] = intakeReconciliationFindings(updated);
    expect(finding).toMatchObject({
      severity: "Critical",
      status: "Open",
      humanJudgmentRequired: true,
      source: "Deterministic",
    });
    expect(validateCanonicalProject(updated)).toContainEqual(finding);
    expect(evaluatePrdApproval(updated).allowed).toBe(false);
    const reconciliationReason =
      "Review and reconcile the latest human intake decisions against this exact draft version before final sign-off.";
    expect(
      WorkspaceStateSchema.parse(publicProject(updated).workspace)
        .approvalBlockers,
    ).toContainEqual(expect.objectContaining({ detail: reconciliationReason }));
    expect(evaluateCanonicalExportApproval(updated).allowed).toBe(false);
    expect(JSON.stringify(draft)).toBe(before);
    const reviewed = structuredClone(updated);
    reviewed.approvals.push({
      approvalId: "human-confirmed-intake-reconciliation",
      projectId: reviewed.metadata.projectId,
      artifactType: "Blocker override",
      artifactId: finding!.findingId,
      status: "Overridden",
      actorType: "Human",
      actorId: "named-reviewer",
      actorDisplayName: "Named reviewer",
      persona: "Business Analyst",
      rationale:
        "Reviewed the current prose and confirm it reflects this specific recorded human decision.",
      approvedAt: new Date(
        Date.parse(updated.metadata.updatedAt) + 1,
      ).toISOString(),
    });
    expect(intakeReconciliationFindings(reviewed)[0]!.status).toBe(
      "Overridden",
    );
    expect(
      WorkspaceStateSchema.parse(publicProject(reviewed).workspace)
        .approvalBlockers,
    ).not.toContainEqual(
      expect.objectContaining({ detail: reconciliationReason }),
    );
    const foreignApproval = structuredClone(reviewed);
    foreignApproval.approvals.at(-1)!.projectId = "foreign-project";
    expect(intakeReconciliationFindings(foreignApproval)[0]!.status).toBe(
      "Open",
    );
    expect(evaluateCanonicalExportApproval(foreignApproval).allowed).toBe(
      false,
    );
    // A prior confirmation is not inherited by a later edited document version.
    reviewed.prd!.version = "0.3";
    expect(intakeReconciliationFindings(reviewed)[0]!.findingId).not.toBe(
      finding!.findingId,
    );
    expect(intakeReconciliationFindings(reviewed)[0]!.status).toBe("Open");
    expect(
      WorkspaceStateSchema.parse(publicProject(reviewed).workspace)
        .approvalBlockers,
    ).toContainEqual(expect.objectContaining({ detail: reconciliationReason }));
    expect(evaluateCanonicalExportApproval(reviewed).allowed).toBe(false);
  });

  it("refuses resolution writes on an approved document or while a model operation is active", () => {
    const draft = runDemoAction(
      draftingOverride(finishOrdinary(analyzed())),
      "generate-prd",
    );
    const approved = structuredClone(draft);
    approved.prd!.status = "Approved";
    expect(() => resolveIntakeBlocker(approved, resolution(approved))).toThrow(
      "immutable",
    );
    expect(
      approved.intakeBlockers.every((entry) => entry.status === "Open"),
    ).toBe(true);
    for (const state of ["GENERATING", "REVISING", "MODEL_REVIEW"] as const) {
      const busy = structuredClone(draft);
      busy.workflowRuns.at(-1)!.state = state;
      expect(() => resolveIntakeBlocker(busy, resolution(busy))).toThrow(
        "active operation",
      );
    }
  });
});
