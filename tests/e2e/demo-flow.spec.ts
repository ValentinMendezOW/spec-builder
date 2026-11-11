import { projectWorkspace } from "@/lib/ux/workspace";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import type { CanonicalProject } from "@/lib/schemas";
import { demoIntakeAnswer } from "@/tests/e2e/demo-intake";

test.beforeEach(async ({ request }) => {
  const response = await request.post("/api/projects/demo/actions", {
    data: { action: "RESET_DEMO", payload: {} },
  });
  expect(response.ok()).toBeTruthy();
});

test("complete demo journey produces a signed-off BRD package", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const suggestedQuestionIds: string[] = [];
  let clarificationQuestions: CanonicalProject["clarificationQuestions"] = [];
  await page.route(
    "**/api/projects/*/clarifications/suggest",
    async (route) => {
      const { questionId } = route.request().postDataJSON() as {
        questionId: string;
      };
      suggestedQuestionIds.push(questionId);
      const question = clarificationQuestions.find(
        (candidate) => candidate.questionId === questionId,
      );
      expect(question).toBeDefined();
      await route.fulfill({
        json: {
          data: {
            suggestion: demoIntakeAnswer(question!),
            basis: "Proposed assumption",
            sourceReferences: [],
            humanReviewRequired: true,
            rationale:
              "The supplied source package directly supports this proposed answer.",
            model: "test-qa-model",
            latencyMs: 25,
          },
        },
      });
    },
  );
  await page.goto("/");
  await page.getByTestId("persona-selector").click();
  await page.locator("#local-author-name").fill("Mariana López");
  await page
    .getByRole("menuitemradio", { name: "App Owner", exact: true })
    .click();
  const retiredClientLabel = String.fromCharCode(66, 66, 86, 65);
  await expect(page.locator("body")).not.toContainText(retiredClientLabel);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    "href",
    /\/icon\.svg/,
  );
  await expect(page.getByTestId("dashboard-screen")).toBeVisible();
  await expect(
    page
      .locator(".workflow-journey")
      .getByRole("button", { name: /Epics & stories/ }),
  ).toHaveCount(0);
  await expect(page.getByTestId("nav-jira-backlog")).toHaveCount(0);
  const expectedAgents = [
    ["agent-source-synthesis", "Retrieval agent"],
    ["agent-context-qa", "Intake & Q&A agent"],
    ["agent-template-authoring", "Drafting & template agent"],
    ["agent-compliance-controls", "Critic & Quality Guide agent"],
    ["agent-targeted-remediation", "Citation & remediation agent"],
    ["agent-supervisor", "Supervisor agent"],
  ] as const;
  await expect(page.getByTestId("agent-team").locator("li")).toHaveCount(
    expectedAgents.length,
  );
  for (const [testId, name] of expectedAgents) {
    await expect(page.getByTestId(testId)).toContainText(name);
  }
  await expect(page.getByTestId("agent-backlog-decomposition")).toHaveCount(0);
  await expect(page.getByTestId("pilot-definition-of-done")).toHaveCount(0);
  await expect(page.locator(".workflow-journey__actor")).toHaveCount(0);
  await expect(page.locator(".topbar")).not.toContainText("Live-model mode");
  await expect(page.locator(".topbar")).not.toContainText(
    "Human review required",
  );
  await page.getByTestId("review-open-findings").click();
  await expect(page.getByTestId("dashboard-review-queue")).toBeVisible();
  await page
    .getByTestId("dashboard-review-queue")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.getByTestId("nav-project-setup").click();
  const setup = page.getByTestId("project-setup-screen");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await setup
    .getByRole("button", { name: "Quality Guide", exact: true })
    .click();
  await expect(
    setup.getByLabel(/^Who coordinates the quality review\?/),
  ).toBeVisible();
  await expect(
    setup.getByLabel("Quality Guide or review expectations", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Jira structure")).toHaveCount(0);
  await expect(page.getByText("SETUP CHECKLIST", { exact: true })).toHaveCount(
    0,
  );
  await page.getByTestId("nav-dashboard").click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "artifacts/demo-dashboard.png",
    fullPage: true,
  });

  await page.getByTestId("open-demo-project").click();
  await expect(page.getByTestId("readiness-screen")).toBeVisible();
  await expect(page.getByTestId("run-readiness")).toBeEnabled();

  await page.getByTestId("nav-sources").click();
  await expect(page.getByTestId("sources-screen")).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "alta-digital-pyme-product-brief.docx",
    }),
  ).toBeVisible();
  await page.getByTestId("load-demo-source-pack").click();
  await expect(page.getByTestId("load-demo-source-pack")).toContainText(
    "source pack loaded",
  );
  await expect(
    page.getByRole("button", {
      name: /sme-digital-onboarding-quality-guide\.md/i,
    }),
  ).toBeVisible();
  const pythonSource = page.getByRole("button", {
    name: /alta-digital-pyme-expediente-service\.py/i,
  });
  await expect(pythonSource).toContainText("Source code");
  await expect(page.locator(".source-list > .source-row")).toHaveCount(8);
  await pythonSource.click();
  const sourceViewer = page.getByTestId("source-viewer");
  await expect(sourceViewer).toBeVisible();
  await expect(sourceViewer).toContainText("REUSE_WINDOW_DAYS = 45");
  await sourceViewer
    .getByRole("button", { name: "Close source viewer" })
    .click();

  await page.getByRole("button", { name: "Next: start AI discovery" }).click();
  await expect(page.getByTestId("readiness-screen")).toBeVisible();
  await expect(page.getByTestId("workflow-notice")).toContainText(
    "Run Readiness completed",
  );
  const clarificationChat = page.getByTestId("clarification-chat");
  await expect(clarificationChat).toBeVisible();
  await expect(clarificationChat).toContainText(
    /For (Product Owner|Solutions Architect)/,
  );
  const initialProject = (
    await (await page.request.get("/api/projects/demo")).json()
  ).data as CanonicalProject;
  clarificationQuestions = initialProject.clarificationQuestions;
  expect(
    initialProject.clarificationQuestions.filter(
      (question: { status: string }) => question.status === "Open",
    ).length,
  ).toBeGreaterThan(2);
  await expect(page.getByTestId("stakeholder-checklist")).toBeVisible();
  const questions = initialProject.clarificationQuestions.filter(
    (question: { status: string }) => question.status === "Open",
  );
  let recordedAnswers = initialProject.clarificationAnswers.length;
  for (const question of questions) {
    await expect(page.getByTestId("answer-questions-with-ai")).toBeVisible();
    const suggestionResponse = page.waitForResponse(
      "**/clarifications/suggest",
    );
    await page.getByTestId("answer-questions-with-ai").click();
    await suggestionResponse;
    await expect(page.getByTestId("chat-input")).toHaveValue(
      demoIntakeAnswer(question),
    );
    await expect(page.getByTestId("send-chat-answer")).toBeDisabled();
    await page
      .getByRole("combobox", { name: "Record this response as", exact: true })
      .selectOption("Answered");
    expect(suggestedQuestionIds.at(-1)).toBe(question.questionId);
    const proposed = (
      await (await page.request.get("/api/projects/demo")).json()
    ).data;
    expect(proposed.clarificationAnswers).toHaveLength(recordedAnswers);
    const saveResponse = page.waitForResponse("**/actions");
    await page.getByTestId("send-chat-answer").click();
    await saveResponse;
    await expect(page.getByTestId("workflow-notice")).toContainText(
      "Answer Clarification completed",
    );
    recordedAnswers += 1;
  }
  expect(suggestedQuestionIds).toHaveLength(questions.length);
  await expect(page.getByTestId("answer-questions-with-ai")).toHaveCount(0);
  await expect(clarificationChat).toContainText(
    "Reduce duplicate dossier creation",
  );
  await expect(page.getByTestId("generate-prd")).toBeEnabled();

  await page.getByTestId("generate-prd").click();
  await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();
  await expect(page.locator(".section-quality").first()).toContainText(
    "Draft quality:",
  );
  const beforeFeedbackProject = (
    await (await page.request.get("/api/projects/demo")).json()
  ).data as CanonicalProject;
  const draftFeedback = page.getByTestId("draft-feedback");
  await draftFeedback.locator("summary").click();
  await draftFeedback
    .getByRole("button", { name: "Needs improvement" })
    .click();
  await draftFeedback
    .getByLabel("What would improve this draft? (optional)")
    .fill(
      "Clarify the accountable operations owner in the complete first draft.",
    );
  await draftFeedback
    .getByRole("button", { name: "Save feedback", exact: true })
    .click();
  await expect(draftFeedback).toContainText("Feedback saved for this version");
  const feedbackProject = (
    await (await page.request.get("/api/projects/demo")).json()
  ).data;
  expect(feedbackProject.draftFeedback.at(-1)).toMatchObject({
    rating: "Needs improvement",
    sectionId: null,
    versionId: feedbackProject.prdVersions.at(-1).versionId,
  });
  expect(feedbackProject.prd).toEqual(beforeFeedbackProject.prd);
  expect(feedbackProject.prdVersions).toEqual(
    beforeFeedbackProject.prdVersions,
  );
  expect(feedbackProject.approvals).toEqual(beforeFeedbackProject.approvals);
  await page.locator(".citation-list button").first().click();
  await expect(
    page.getByRole("complementary", {
      name: "Source evidence and review details",
    }),
  ).toBeVisible();
  const evidenceDrawer = page.getByRole("complementary", {
    name: "Source evidence and review details",
  });
  await expect(evidenceDrawer.getByText("Risk reviewer")).toHaveCount(0);
  await evidenceDrawer.getByRole("button", { name: "History" }).click();
  await expect(evidenceDrawer.getByText("AGENT RUN HISTORY")).toBeVisible();
  await expect(
    evidenceDrawer.getByRole("button", { name: "Open full run history" }),
  ).toBeVisible();
  await evidenceDrawer
    .getByRole("button", { name: "Close evidence drawer" })
    .click();
  await page.locator('[data-testid^="edit-section-"]').first().click();
  await expect(page.locator(".prd-section-editor textarea")).toBeVisible();
  await page
    .locator(".prd-section-editor")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "artifacts/demo-brd-workspace.png",
    fullPage: true,
  });

  await page.getByTestId("nav-quality-review").click();
  await page.getByTestId("run-quality-review").click();
  await expect(page.getByTestId("workflow-notice")).toContainText(
    "Run Review completed",
  );
  const qaAgent = page.getByTestId("qa-remediation-agent");
  await expect(
    page.getByRole("heading", { name: "Domain Quality Guide review" }),
  ).toBeVisible();
  await expect(qaAgent).toContainText("Citation & remediation agent");

  const autoFindings = page.locator(
    '[data-testid^="review-finding-"][data-resolution="auto"]',
  );
  const humanFindings = page.locator(
    '[data-testid^="review-finding-"][data-resolution="human"]',
  );
  await expect
    .poll(
      async () => (await autoFindings.count()) + (await humanFindings.count()),
    )
    .toBeGreaterThan(0);
  const autoFindingCount = await autoFindings.count();
  const humanFindingCount = await humanFindings.count();
  expect(autoFindingCount).toBeGreaterThan(0);
  expect(autoFindingCount).toBeLessThanOrEqual(2);
  expect(humanFindingCount).toBeLessThanOrEqual(1);

  const heroConfirmation = page.getByTestId(
    "confirm-human-finding-from-quality",
  );
  const findingConfirmation = page
    .locator('[data-testid^="confirm-finding-"]')
    .first();
  if ((await heroConfirmation.count()) > 0) {
    await heroConfirmation.click();
    await expect(page.getByTestId("human-finding-dialog")).toBeVisible();
    await expect(
      page.getByTestId("human-finding-dialog").locator("textarea"),
    ).toBeEditable();
    await expect(page.getByTestId("human-finding-dialog")).toContainText(
      "Suggested rationale",
    );
    await page.getByTestId("save-human-finding").click();
    await expect(page.getByTestId("workflow-notice")).toContainText(
      "Quality decision recorded. Review any remaining requirements before approval.",
    );
    await expect(heroConfirmation).toHaveCount(0);
  } else if ((await findingConfirmation.count()) > 0) {
    await findingConfirmation.click();
    await expect(page.getByTestId("human-finding-dialog")).toBeVisible();
    await expect(
      page.getByTestId("human-finding-dialog").locator("textarea"),
    ).toBeEditable();
    await expect(page.getByTestId("human-finding-dialog")).toContainText(
      "Suggested rationale",
    );
    await page.getByTestId("save-human-finding").click();
    await expect(page.getByTestId("workflow-notice")).toContainText(
      "Quality decision recorded. Review any remaining requirements before approval.",
    );
    await expect(findingConfirmation).toHaveCount(0);
  }

  const inlineEdit = autoFindings
    .locator('[data-testid^="edit-finding-"]')
    .first();
  if ((await inlineEdit.count()) > 0) {
    const editTestId = await inlineEdit.getAttribute("data-testid");
    if (!editTestId) throw new Error("Inline finding editor ID is missing.");
    const findingId = editTestId.slice("edit-finding-".length);
    await inlineEdit.click();
    const inlineEditor = page.getByTestId(`inline-finding-editor-${findingId}`);
    const inlineTextarea = inlineEditor.locator("textarea");
    await expect(inlineEditor).toBeVisible();
    await inlineTextarea.fill(
      `${await inlineTextarea.inputValue()}\n\nReviewed directly against the Quality Guide recommendation.`,
    );
    await page.getByTestId(`save-finding-${findingId}`).click();
    await expect(page.getByTestId("workflow-notice")).toContainText(
      "Save BRD completed",
    );
    await expect(page.getByTestId("quality-review-screen")).toBeVisible();
    await expect(page.getByTestId("prd-workspace-screen")).toHaveCount(0);
    await expect(page.getByTestId("workspace-quality-status")).toHaveText(
      "Provisional checks",
    );
    await expect(page.getByTestId("signoff-brd-from-quality")).toHaveCount(0);
    await expect(page.getByTestId("prepare-and-approve-brd")).toHaveCount(0);
    await expect(page.getByTestId("approval-dialog")).toHaveCount(0);
    expect(
      (await page.request.get("/api/projects/demo/exports/prd-docx")).status(),
    ).toBe(403);
    await expect(page.getByTestId("run-quality-review")).toBeEnabled();
    await page.getByTestId("run-quality-review").click();
    await expect(page.getByTestId("workflow-notice")).toContainText(
      "Run Review completed",
    );
    await expect(page.getByTestId("workspace-quality-status")).toHaveText(
      "Formal review recorded",
    );
  }

  const fixFindings = page.getByTestId("run-qa-remediation-agent");
  if ((await fixFindings.count()) > 0) {
    await fixFindings.click();
    await expect(page.getByTestId("workflow-notice")).toContainText(
      /AI (pass complete|fixes applied)/,
    );
    await expect(fixFindings).toHaveCount(0);
    await expect(qaAgent).toBeVisible();
    await expect(page.getByTestId("qa-remediation-status")).toContainText(
      /AI pass is complete|Automated fixes are applied|Quality Guide gates|reviewed source link/,
    );
  } else {
    await expect(qaAgent).toBeVisible();
    await expect(page.getByTestId("qa-remediation-status")).toContainText(
      /human judgment|no safe automated changes|Quality Guide gates|reviewed source link/,
    );
  }

  const prepareApproval = page.getByTestId("prepare-and-approve-brd");
  if ((await prepareApproval.count()) > 0) {
    await prepareApproval.click();
  } else {
    await expect(page.getByTestId("signoff-brd-from-quality")).toBeVisible();
    await page.getByTestId("signoff-brd-from-quality").click();
  }
  await expect(page.getByTestId("approval-dialog")).toBeVisible();
  await page.getByTestId("approval-dialog").getByRole("checkbox").check();
  await page.getByTestId("confirm-approval").click();
  await expect(page.getByTestId("workflow-notice")).toContainText(
    "Approve BRD completed",
    { ignoreCase: true },
  );
  await expect(
    page.getByRole("button", { name: "Download signed-off BRD" }),
  ).toBeVisible();
  await expect(page.getByTestId("review-approval-requirements")).toHaveCount(0);
  const signedResponse = await page.request.get("/api/projects/demo");
  expect(signedResponse.ok()).toBeTruthy();
  const signedEnvelope = await signedResponse.json();
  const signedProject = signedEnvelope.data.project ?? signedEnvelope.data;
  expect(signedProject.prd.version).toBe("1.0-approved");
  expect(signedProject.prd.approval).toMatchObject({
    actorType: "Human",
    actorDisplayName: "Mariana López",
  });

  await page.getByTestId("nav-run-history").click();
  await expect(page.getByTestId("version-history")).toBeVisible();
  await expect(page.getByLabel("Saved version")).toHaveValue(
    signedProject.prdVersions.at(-1).versionId,
  );
  await expect(page.getByTestId("version-history")).toContainText(
    "Changes from",
  );
  await page
    .getByTestId("version-history")
    .locator(".version-history__snapshot > summary")
    .click();
  await expect(
    page.getByTestId("version-history").locator(".version-history__snapshot"),
  ).toContainText(signedProject.prd.title);

  await page.getByTestId("nav-exports").click();
  await expect(page.getByTestId("exports-screen")).toBeVisible();
  await expect(page.getByText("JIRA", { exact: true })).toHaveCount(0);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download BRD in Markdown" }).click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const markdown = await readFile(downloadPath!, "utf8");
  expect(markdown).toContain("BRD");
  expect(markdown).toContain("Template: brd-standard-v1");
  expect(markdown).not.toMatch(/\bPRD\b/);
  expect(markdown).not.toContain("Jira backlog");

  const annexDownloadPromise = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download Technical requirements annex" })
    .click();
  const annexDownload = await annexDownloadPromise;
  const annexPath = await annexDownload.path();
  expect(annexPath).not.toBeNull();
  const annex = await readFile(annexPath!, "utf8");
  expect(annex).toContain("Technical requirements annex");
  expect(annex).toContain("Technical requirements and acceptance criteria");

  // A person explicitly starts another intake cycle; approved history remains immutable.
  await page.getByTestId("nav-prd-workspace").click();
  await expect(page.locator('[data-testid^="edit-requirement-"]')).toHaveCount(
    0,
  );
  await page.getByTestId("start-new-version").click();
  const newVersionDialog = page.getByTestId("start-version-dialog");
  await expect(newVersionDialog).toBeVisible();
  await newVersionDialog
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  expect(
    (await (await page.request.get("/api/projects/demo")).json()).data.prd,
  ).toEqual(signedProject.prd);
  await page.getByTestId("start-new-version").click();
  await expect(
    newVersionDialog.getByRole("button", {
      name: "Start new version",
      exact: true,
    }),
  ).toBeDisabled();
  await newVersionDialog
    .getByRole("textbox", { name: "Reason for this version", exact: true })
    .fill(
      "Clarify operations case ownership within the approved mobile and Web PyME pilot.",
    );
  await newVersionDialog
    .getByRole("textbox", { name: "Scope for the next version", exact: true })
    .fill(
      "Keep the existing mobile and Web PyME release boundaries. Add explicit operations case ownership and review the newly supplied decision note.",
    );
  const startResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/actions") &&
      response.request().postDataJSON()?.action === "START_NEW_VERSION",
  );
  await newVersionDialog
    .getByRole("button", { name: "Start new version", exact: true })
    .click();
  expect((await startResponse).ok()).toBeTruthy();
  await expect(newVersionDialog).toHaveCount(0);
  await expect(page.getByTestId("sources-screen")).toBeVisible();
  await expect(page.getByTestId("new-version-scope")).toContainText(
    "Add explicit operations case ownership",
  );
  const newIntake = (
    await (await page.request.get("/api/projects/demo")).json()
  ).data as CanonicalProject;
  expect(newIntake.metadata.projectId).toBe(signedProject.metadata.projectId);
  expect(newIntake.prd).toBeNull();
  expect(newIntake.qualityReport).toBeNull();
  expect(newIntake.prdVersions).toEqual(signedProject.prdVersions);
  expect(newIntake.approvals).toEqual(signedProject.approvals);
  expect(newIntake.sources).toEqual(signedProject.sources);
  expect(newIntake.intakeArchives.at(-1)).toMatchObject({
    versionId: signedProject.prdVersions.at(-1).versionId,
    sources: signedProject.sources,
    qualityReport: signedProject.qualityReport,
  });

  await page.getByTestId("nav-run-history").click();
  const archivedContext = page.getByTestId("version-context");
  await archivedContext.locator(":scope > summary").click();
  await expect(archivedContext).toContainText("Archived source evidence");
  await expect(archivedContext).toContainText(
    "alta-digital-pyme-product-brief.docx",
  );
  await archivedContext
    .getByText("Quality review at this version", { exact: true })
    .click();
  await expect(archivedContext).toContainText(
    `Recorded score: ${signedProject.qualityReport.compositePercent}%`,
  );
  await expect(
    page.getByRole("button", { name: "Download metrics" }),
  ).toBeDisabled();

  await page.getByTestId("nav-sources").click();
  await page.getByRole("button", { name: "Paste text", exact: true }).click();
  await page
    .getByLabel("Source name", { exact: true })
    .fill("Operations ownership decision for the next version");
  await page
    .getByTestId("source-paste")
    .fill(
      "The agreed mobile and Web PyME pilot retains its existing release boundary. Every operations exception case must record its accountable case owner and the handoff decision. The Product Owner and operations lead confirm this additional ownership clarity.",
    );
  await page.getByTestId("add-source").click();
  await expect(page.getByTestId("workflow-notice")).toContainText(
    "Source added and safely extracted",
  );
  const withNewSource = (
    await (await page.request.get("/api/projects/demo")).json()
  ).data as CanonicalProject;
  expect(withNewSource.sources).toHaveLength(signedProject.sources.length + 1);
  expect(withNewSource.prdVersions).toEqual(signedProject.prdVersions);
  expect(withNewSource.intakeArchives.at(-1)?.sources).toEqual(
    signedProject.sources,
  );
  const nextAnalysisResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/actions") &&
      response.request().postDataJSON()?.action === "RUN_READINESS",
  );
  await page.getByRole("button", { name: "Next: start AI discovery" }).click();
  expect((await nextAnalysisResponse).ok()).toBeTruthy();
  await expect(page.getByTestId("readiness-screen")).toBeVisible();
  await expect(page.getByTestId("workflow-notice")).toContainText(
    "Run Readiness completed",
  );
  const nextReadinessEnvelope = await (
    await page.request.get("/api/projects/demo")
  ).json();
  const nextReadiness = nextReadinessEnvelope.data as CanonicalProject;
  expect(nextReadinessEnvelope.data.state).toBe("CLARIFICATION_REQUIRED");
  expect(nextReadiness.readiness).not.toBeNull();
  expect(
    nextReadiness.clarificationQuestions.filter(
      (question) => question.status === "Open",
    ).length,
  ).toBeGreaterThan(2);
  clarificationQuestions = nextReadiness.clarificationQuestions;
  for (const question of nextReadiness.clarificationQuestions.filter(
    (question) => question.status === "Open" || question.status === "Deferred",
  )) {
    expect(
      (
        await page.request.post("/api/projects/demo/actions", {
          data: {
            action: "ANSWER_CLARIFICATION",
            payload: {
              questionId: question.questionId,
              answer: demoIntakeAnswer(question),
              disposition: "Answered",
              actorId: "business-analyst",
              actorDisplayName: "Business Analyst",
            },
          },
        })
      ).ok(),
    ).toBeTruthy();
  }
  const nextReadyEnvelope = await (
    await page.request.get("/api/projects/demo")
  ).json();
  expect(nextReadyEnvelope.data.state).toBe("READY_TO_GENERATE");
  expect(
    nextReadyEnvelope.data.clarificationQuestions.filter(
      (question: { status: string }) => question.status === "Open",
    ),
  ).toEqual([]);
  expect(
    nextReadyEnvelope.data.stakeholderInputs.filter(
      (stakeholder: { inputStatus: string }) =>
        stakeholder.inputStatus === "Pending",
    ),
  ).toEqual([]);
  await page.reload();
  await page.getByTestId("nav-readiness").click();
  await expect(page.getByTestId("generate-prd")).toBeEnabled();
  await page.getByTestId("generate-prd").click();
  await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();
  const regenerated = (
    await (await page.request.get("/api/projects/demo")).json()
  ).data as CanonicalProject;
  expect(Number.parseFloat(regenerated.prd!.version)).toBeGreaterThan(
    Number.parseFloat(signedProject.prd.version),
  );
  expect(regenerated.prd!.approval).toBeNull();
  expect(
    regenerated.prdVersions.slice(0, signedProject.prdVersions.length),
  ).toEqual(signedProject.prdVersions);
  expect(regenerated.prdVersions.at(-1)?.previousVersionId).toBe(
    signedProject.prdVersions.at(-1).versionId,
  );
  expect(regenerated.approvals).toEqual(signedProject.approvals);
  expect(
    (await page.request.get("/api/projects/demo/exports/prd-docx")).status(),
  ).toBe(403);
  await page.getByTestId("nav-exports").click();
  await expect(page.getByTestId("export-approval-lock")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Download BRD in DOCX", exact: true }),
  ).toBeDisabled();
});

test("draft authorization starts generation while critical blockers remain open", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "specbuilder.local-identity.v1",
      JSON.stringify({
        id: "local-draft-reviewer",
        name: "Ana Rivera",
        role: "App Owner",
      }),
    );
  });
  const decision =
    "The data owner must confirm whether consent evidence is retained for five or seven years.";
  const project = (state: string, withPrd = false) => ({
    metadata: {
      projectId: "demo",
      name: "Alta Digital PyME",
      productName: "Expediente Único",
      owner: "Francisco",
      demoMode: false,
    },
    sources: [],
    readiness: { criticalBlockers: [decision] },
    intakeBlockers: [
      {
        blockerId: "blocker-retention",
        projectId: "demo",
        runId: "run-blocked",
        origin: "Readiness",
        description: decision,
        questionId: "question-retention",
        targetRole: "Risk or Control Reviewer",
        sourceReferences: [],
        inputFingerprint: "a".repeat(64),
        status: "Open",
        resolutions: [],
      },
    ],
    clarificationQuestions: [],
    clarificationAnswers: [],
    workflowRuns: [{ state }],
    prd: withPrd
      ? {
          version: "0.1",
          title: "Alta Digital PyME PRD",
          status: "Draft",
          sections: [
            {
              sectionId: "summary",
              title: "Executive summary",
              order: 0,
              status: "Draft",
              content:
                "Create a controlled onboarding dossier for PyME clients.",
              requirementIds: [],
            },
          ],
          requirements: [],
        }
      : null,
    qualityReport: null,
    reviewFindings: [],
    jiraWorkItems: [],
    modelUsage: [],
  });
  const actions: string[] = [];

  await page.route(/\/api\/projects\/demo$/, async (route) => {
    await route.fulfill({ json: { data: { project: project("BLOCKED") } } });
  });
  await page.route(/\/api\/projects\/demo\/actions$/, async (route) => {
    const request = route.request().postDataJSON() as {
      action: string;
      payload?: Record<string, unknown>;
    };
    actions.push(request.action);
    if (request.action === "OVERRIDE_BLOCKER") {
      expect(request.payload?.actorId).toBe("local-draft-reviewer");
      expect(request.payload?.actorDisplayName).toBe("Ana Rivera");
      expect(request.payload?.actorRole).toBe("App Owner");
      expect(request.payload?.rationale).toContain("approved BRD drafting");
      await route.fulfill({
        json: { data: { project: project("READY_TO_GENERATE") } },
      });
      return;
    }
    await route.fulfill({
      json: { data: { project: project("GENERATED", true) } },
    });
  });

  await page.goto("/");
  await page.getByTestId("nav-readiness").click();
  await expect(
    page.getByTestId("readiness-blockers").getByText(decision, { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("chat-input")).toHaveCount(0);
  await page.getByTestId("approve-critical-and-continue").click();

  await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();
  await expect(page.getByTestId("page-title")).toHaveText(
    "Alta Digital PyME BRD",
  );
  expect(actions).toEqual(["OVERRIDE_BLOCKER", "GENERATE_PRD"]);
  await page.getByTestId("nav-readiness").click();
  const blockers = page.getByTestId("readiness-blockers");
  await expect(blockers.getByText(decision, { exact: true })).toBeVisible();
  await expect(blockers.locator(".intake-blocker__status")).toHaveText("Open");
  await expect(blockers).toContainText(
    "Reconcile the draft with the human decision",
  );
  await expect(
    blockers.getByRole("button", { name: "Review the draft" }),
  ).toBeVisible();
  await page.getByTestId("nav-exports").click();
  await expect(
    page.getByRole("button", { name: "Download BRD in DOCX", exact: true }),
  ).toBeDisabled();
  expect(actions).toEqual(["OVERRIDE_BLOCKER", "GENERATE_PRD"]);
});

test("primary dashboard has valid share metadata and no serious accessibility violations", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("SpecBuilder | AI-assisted BRD workspace");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /Turn source documents and code into traceable, review-ready BRDs/,
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /\/specbuilder-social-preview\.png$/,
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  );
  expect(
    (await page.request.get("/specbuilder-social-preview.png")).ok(),
  ).toBeTruthy();
  await expect(page.getByTestId("dashboard-screen")).toBeVisible({
    timeout: 30_000,
  });
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.filter((violation) =>
      ["serious", "critical"].includes(violation.impact ?? ""),
    ),
  ).toEqual([]);
});

for (const viewport of [
  { name: "desktop", width: 1440, height: 1000 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`workflow navigation retains the clicked step and puts the intake agent first on ${viewport.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    let project = createDemoProject();
    project.workflowRuns[0]!.state = "HUMAN_REVIEW";
    project.readiness!.criticalBlockers = [
      "The Product Owner must confirm the disputed branch-assisted pilot scope.",
    ];
    const attemptedWrites: string[] = [];
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (!["GET", "HEAD"].includes(request.method())) {
        attemptedWrites.push(
          `${request.method()} ${new URL(request.url()).pathname}`,
        );
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });
    await page.route(/\/api\/projects\/demo$/, (route) =>
      route.fulfill({
        json: { data: { ...project, workspace: projectWorkspace(project) } },
      }),
    );
    await page.goto("/");
    await expect(page.getByTestId("dashboard-screen")).toBeVisible();

    const journey = page.getByTestId("persisted-workflow-progress");
    const progress = journey.getByRole("progressbar");
    const savedProgress = await progress.getAttribute("value");
    await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
    const step = (stage: string) =>
      page.getByTestId(`workspace-stage-${stage}`);
    async function expectSelected(stage: string) {
      await expect(step(stage)).toHaveAttribute("aria-current", "page");
      await expect(journey.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(progress).toHaveAttribute("value", savedProgress!);
    }
    async function navigateSidebar(testId: string) {
      if (viewport.name === "mobile")
        await page.getByRole("button", { name: "Open navigation" }).click();
      await page.getByTestId(testId).click();
    }
    await expectSelected("quality");
    await step("discovery").click();
    await expect(page.getByTestId("readiness-screen")).toBeVisible();
    await expectSelected("discovery");
    await step("drafting").press("Enter");
    await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();
    await expectSelected("drafting");
    await step("discovery").click();
    await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
    const readiness = page.getByTestId("readiness-screen");
    await page.evaluate(() => document.fonts.ready);
    const sections = [
      readiness.locator(":scope > .screen-header"),
      page.getByTestId("clarification-chat"),
      page.getByTestId("readiness-blockers"),
      page.getByTestId("stakeholder-checklist"),
      readiness.locator(":scope > .discovery-question-list"),
    ];
    const bounds = await Promise.all(
      sections.map((section) => section.boundingBox()),
    );
    for (let index = 1; index < bounds.length; index++) {
      const previous = bounds[index - 1];
      const current = bounds[index];
      expect(previous).not.toBeNull();
      expect(current).not.toBeNull();
      const gap = current!.y - previous!.y - previous!.height;
      expect(gap).toBeGreaterThanOrEqual(17.5);
      expect(gap).toBeLessThanOrEqual(28.5);
    }
    await expect(readiness.locator(":scope > .screen-header")).toBeInViewport();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await mkdir("output/playwright", { recursive: true });
    await page.screenshot({
      path: `output/playwright/spec-readiness-agent-first-${viewport.name}.png`,
      fullPage: true,
    });

    await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
    await step("quality").click();
    await expect(page.getByTestId("quality-review-screen")).toBeVisible();
    await expectSelected("quality");
    await step("approval").click();
    await expect(page.getByTestId("quality-review-screen")).toBeVisible();
    await expectSelected("approval");
    await navigateSidebar("nav-readiness");
    await expectSelected("discovery");
    await navigateSidebar("nav-sources");
    await expectSelected("discovery");
    await navigateSidebar("nav-prd-workspace");
    await expectSelected("drafting");
    await navigateSidebar("nav-run-history");
    await expect(page.getByTestId("run-history-screen")).toBeVisible();
    await expectSelected("quality");
    await navigateSidebar("nav-settings");
    await expect(page.getByTestId("settings-screen")).toBeVisible();
    await expectSelected("quality");
    await navigateSidebar("nav-dashboard");
    await expectSelected("quality");
    project = createDemoStarterProject();
    await page.reload();
    await expect(page.getByTestId("dashboard-screen")).toBeVisible();
    await expect(progress).toHaveAttribute("value", "0");
    await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
    await expect(step("discovery")).toHaveAttribute("aria-current", "page");
    for (const stage of ["drafting", "quality", "approval", "export"]) {
      await expect(step(stage)).toHaveAttribute("data-status", "upcoming");
      await expect(step(stage)).not.toHaveAttribute("aria-current", "page");
    }
    expect(attemptedWrites).toEqual([]);
  });
}
