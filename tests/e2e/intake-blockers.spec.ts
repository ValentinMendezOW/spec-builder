import { mkdir, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { composeAnalysisDocument } from "@/lib/exports/analysis-document";

import { createDemoProject } from "@/fixtures/demo-project";
import {
  addIntakeBlockers,
  refreshIntakeBlockers,
  recordIntakeDraftOverride,
  resolveIntakeBlocker,
} from "@/lib/workflow/intake-blockers";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";

for (const withDraft of [false, true]) {
  test(`specific human blocker resolution ${withDraft ? "during draft review requires reconciliation" : "preserves other open blockers"}`, async ({
    page,
  }) => {
    let project = createDemoProject();
    const browserWarnings: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "warning" || message.type() === "error")
        browserWarnings.push(message.text());
    });
    page.on("pageerror", (error) => browserWarnings.push(error.message));
    const source = project.sources.find(
      (entry) => entry.included && entry.extractionStatus === "Extracted",
    )!;
    const chunk = source.chunks[0]!;
    const references = [chunk.text.slice(0, 40), chunk.text.slice(40, 80)].map(
      (snippet) => ({
        documentId: source.documentId,
        chunkId: chunk.chunkId,
        pageNumber: chunk.pageNumber,
        sectionHeading: chunk.sectionHeading,
        sourceAuthority: source.authority,
        shortEvidenceSnippet: snippet.trim(),
      }),
    );
    project.prd!.requirements[0]!.sourceReferences = references;
    project.prdVersions.at(-1)!.snapshot = structuredClone(project.prd!);
    const draft = structuredClone(project.prd!);
    project.prd = null;
    project.qualityReport = null;
    project.reviewFindings = [];
    project.modelUsage = [];
    project.approvals = [];
    project.clarificationQuestions = [];
    project.clarificationAnswers = [];
    project.intakeBlockers = [];
    project.intakeDraftOverride = null;
    project.readiness!.criticalBlockers = [
      "The retention owner must confirm the scope and reviewed evidence.",
      "The architecture owner must confirm service recovery responsibility.",
    ];
    project.workflowRuns.at(-1)!.state = "BLOCKED";
    addIntakeBlockers(
      project,
      project.readiness!.criticalBlockers,
      "Readiness",
    );
    refreshIntakeBlockers(project);
    const first = project.intakeBlockers[0]!;
    const second = structuredClone(project.intakeBlockers[1]!);
    project.clarificationAnswers.push({
      answerId: "ordinary-assumption",
      questionId: first.questionId,
      disposition: "Continue with assumption",
      response:
        "A provisional retention assumption still awaits accountable evidence.",
      answeredBy: "Product Owner",
      answeredAt: project.metadata.updatedAt,
    });
    if (withDraft) {
      recordIntakeDraftOverride(
        project,
        "Preview a draft while both accountable intake blockers remain open.",
        "business-analyst",
        "Business Analyst",
        project.metadata.updatedAt,
      );
      project.prd = draft;
      project.prd.status = "Draft";
      project.prd.approval = null;
      project.workflowRuns.at(-1)!.state = "GENERATED";
    }
    const question = project.clarificationQuestions.find(
      (entry) => entry.questionId === first.questionId,
    )!;
    question.sourceReferences = references;
    const before = structuredClone(project);
    const actions: Array<{ action: string; payload: Record<string, unknown> }> =
      [];
    const url = `/api/projects/${project.metadata.projectId}`;
    await page.route(`**${url}`, (route) =>
      route.fulfill({
        json: {
          data: {
            ...project,
            currentExportApproval: evaluateCanonicalExportApproval(project),
          },
        },
      }),
    );
    await page.route(`**${url}/analysis-preview`, (route) =>
      route.fulfill({ json: { data: composeAnalysisDocument(project) } }),
    );
    await page.route(`**${url}/actions`, (route) => {
      const action = route.request().postDataJSON() as (typeof actions)[number];
      actions.push(action);
      expect(action.action).toBe("RESOLVE_INTAKE_BLOCKER");
      if (actions.length === 1)
        return route.fulfill({
          status: 409,
          json: {
            error: {
              code: "CONFLICT",
              message:
                "Another local operation is still running. Retry after it finishes.",
            },
          },
        });
      project = resolveIntakeBlocker(project, action.payload);
      return route.fulfill({
        json: {
          data: {
            ...project,
            currentExportApproval: evaluateCanonicalExportApproval(project),
          },
        },
      });
    });
    await page.goto(`/?project=${project.metadata.projectId}`);
    await page.getByTestId("persona-selector").click();
    await page.locator("#local-author-name").fill("Camila Torres");
    await page
      .getByRole("menuitemradio", { name: "App Owner", exact: true })
      .click();
    const localIdentity = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("specbuilder.local-identity.v1")!) as {
          id: string;
          name: string;
          role: string;
        },
    );
    expect(localIdentity).toMatchObject({
      name: "Camila Torres",
      role: "App Owner",
    });
    expect(localIdentity.id).toMatch(/^local-/);
    expect(localIdentity.id).not.toBe("app-owner");
    await page.getByTestId("nav-readiness").click();
    const panel = page.getByTestId("readiness-blockers");
    const entry = page.getByTestId(`intake-blocker-${first.blockerId}`);
    await expect(entry).toContainText(first.targetRole);
    await expect(entry).toContainText(
      "Current human disposition: Continue with assumption",
    );
    await expect(entry.locator(".intake-blocker__status")).toHaveText("Open");
    await entry
      .getByRole("button", { name: "Review question", exact: true })
      .click();
    await expect(
      page.locator(`[id="current-clarification-${first.questionId}"]`),
    ).toBeFocused();
    const questionEvidence = page
      .locator(`[id="current-clarification-${first.questionId}"]`)
      .locator(".question-evidence");
    await questionEvidence.locator("summary").click();
    await expect(questionEvidence.locator("li")).toHaveCount(2);
    for (const reference of references)
      await expect(questionEvidence).toContainText(
        reference.shortEvidenceSnippet,
      );
    if (withDraft) {
      await expect(page.getByTestId("chat-input")).toBeDisabled();
      await expect(page.getByTestId("answer-questions-with-ai")).toBeDisabled();
    }
    await entry.locator(".intake-blocker__resolution > summary").click();
    const response =
      "The accountable retention owner confirmed the scope boundary after reviewing the selected source passage.";
    const evidence =
      "The owner reviewed this included workshop passage and recorded the boundary decision for this synthetic case.";
    await entry.getByLabel("Resolution explanation").fill(response);
    await entry.getByLabel("Evidence for this decision").fill(evidence);
    const save = entry.getByRole("button", {
      name: "Record blocker resolution",
      exact: true,
    });
    await expect(save).toBeDisabled();
    await entry.locator(".intake-blocker__source-selection > summary").click();
    await entry
      .locator(".intake-blocker__source-selection input")
      .first()
      .check();
    const confirmation = entry.getByLabel(
      "I confirm this explanation and evidence resolve this specific blocker.",
    );
    await confirmation.check();
    await expect(save).toBeEnabled();
    await entry
      .getByLabel("Evidence for this decision")
      .fill(`${evidence} Human review is complete.`);
    await expect(confirmation).not.toBeChecked();
    await expect(save).toBeDisabled();
    await confirmation.check();
    await save.click();
    await expect(page.getByTestId("workflow-error")).toContainText(
      "Another local operation",
    );
    await expect(entry.getByLabel("Resolution explanation")).toHaveValue(
      response,
    );
    await expect(entry.getByLabel("Evidence for this decision")).toHaveValue(
      `${evidence} Human review is complete.`,
    );
    expect(project).toEqual(before);
    await save.click();
    await expect(entry.locator(".intake-blocker__status")).toHaveText(
      "Resolved",
    );
    expect(actions).toHaveLength(2);
    expect(actions[1]!.payload).toMatchObject({
      blockerId: first.blockerId,
      inputFingerprint: first.inputFingerprint,
      confirmed: true,
      actorId: localIdentity.id,
      actorDisplayName: localIdentity.name,
      response,
      evidence: `${evidence} Human review is complete.`,
      sourceReferences: [
        {
          documentId: source.documentId,
          chunkId: chunk.chunkId,
          pageNumber: chunk.pageNumber,
          sectionHeading: chunk.sectionHeading,
          sourceAuthority: source.authority,
          shortEvidenceSnippet: chunk.text.slice(0, 500).trim(),
        },
      ],
    });
    expect(project.intakeBlockers[1]).toEqual(second);
    expect(project.readiness!.criticalBlockers).toEqual(
      before.readiness!.criticalBlockers,
    );
    expect(project.sources).toEqual(before.sources);
    expect(project.approvals).toEqual([]);
    expect(project.modelUsage).toEqual([]);
    await entry.locator(".intake-blocker__history > summary").click();
    await expect(entry).toContainText(response);
    await expect(entry).toContainText(localIdentity.name);
    await expect(entry).toContainText("Current human disposition: Answered");
    await entry
      .getByRole("button", { name: "Review question", exact: true })
      .click();
    const recordedAnswer = project.clarificationAnswers.find(
      (answer) => answer.questionId === first.questionId,
    )!;
    await expect(
      page.locator(`[id="recorded-clarification-${recordedAnswer.answerId}"]`),
    ).toBeFocused();
    if (withDraft) {
      expect(project.prd!.version).toBe("0.2");
      expect(project.prd!.status).toBe("Draft");
      expect(project.prd!.approval).toBeNull();
      expect(project.prdVersions.slice(0, before.prdVersions.length)).toEqual(
        before.prdVersions,
      );
      expect(project.prd!.sections).toEqual(before.prd!.sections);
      expect(project.qualityReport).toBeNull();
      expect(project.reviewFindings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            category: "Intake decision reconciliation",
            severity: "Critical",
            status: "Open",
          }),
        ]),
      );
      await expect(panel).toContainText("Draft reconciliation required");
      await expect(panel).toContainText("Final exports locked.");
      await page.setViewportSize({ width: 1440, height: 1800 });
      await mkdir("output/playwright", { recursive: true });
      await panel.screenshot({
        path: "output/playwright/spec-blocker-draft-review.png",
      });
      await writeFile(
        "output/playwright/spec-blocker-draft-review-results.json",
        JSON.stringify(
          {
            localOnly: true,
            previousVersion: before.prd!.version,
            currentVersion: project.prd!.version,
            resolvedBlocker: first.blockerId,
            otherBlockerRemainsOpen:
              project.intakeBlockers[1]!.status === "Open",
            humanActor: localIdentity.name,
            sourcesAndPriorSnapshotsPreserved: true,
            draftProseUnchanged: true,
            qualityInvalidated: true,
            reconciliationFindingCriticalOpen: true,
            finalExportAllowed:
              evaluateCanonicalExportApproval(project).allowed,
            approvals: 0,
            modelCalls: 0,
          },
          null,
          2,
        ),
      );
      await panel
        .getByRole("button", { name: "Review the draft", exact: true })
        .click();
      await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();
      const requirement = project.prd!.requirements[0]!;
      expect(requirement.sourceReferences).toEqual(references);
      const citation = `${source.documentId} / ${chunk.chunkId}`;
      const citationButton = page
        .locator(`[id="requirement-${requirement.requirementId}"]`)
        .getByRole("button", { name: citation, exact: true });
      await expect(citationButton).toHaveCount(1);
      await citationButton.click();
      const drawer = page.getByRole("complementary", {
        name: "Source evidence and review details",
      });
      await expect(drawer.locator(".evidence-quote blockquote")).toHaveText(
        chunk.text,
      );
      await expect(drawer).toContainText(source.documentId);
      await drawer
        .getByRole("button", { name: "Close evidence drawer" })
        .click();
    }
    await page.getByTestId("nav-exports").click();
    await expect(page.getByTestId("export-approval-lock")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Download BRD in DOCX", exact: true }),
    ).toBeDisabled();
    expect(actions.map((action) => action.action)).toEqual([
      "RESOLVE_INTAKE_BLOCKER",
      "RESOLVE_INTAKE_BLOCKER",
    ]);
    // Chromium reports the one deliberately rejected save as a resource error.
    // Every other warning, React key collision or uncaught error must be absent.
    expect(browserWarnings).toEqual([
      "Failed to load resource: the server responded with a status of 409 (Conflict)",
    ]);
  });
}
