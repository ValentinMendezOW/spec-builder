import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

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
  await page.route(
    "**/api/projects/*/clarifications/suggest",
    async (route) => {
      const { questionId } = route.request().postDataJSON() as {
        questionId: string;
      };
      suggestedQuestionIds.push(questionId);
      await route.fulfill({
        json: {
          data: {
            suggestion: `Use the source-backed Alta Digital position for ${questionId}, with the accountable owner retained in the decision record.`,
            basis: "Source-backed",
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
  await expect(page.getByTestId("pilot-definition-of-done")).toContainText(
    "Every requirement linked to an identified authoritative source",
  );
  await page.getByTestId("nav-project-setup").click();
  await expect(page.getByText("Named BA / SME reviewer")).toBeVisible();
  await expect(page.getByText("Domain Quality Guide").first()).toBeVisible();
  await expect(page.getByText("Jira structure")).toHaveCount(0);
  await page.getByTestId("nav-dashboard").click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "artifacts/demo-dashboard.png",
    fullPage: true,
  });

  await page.getByTestId("open-demo-project").click();
  await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();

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
      name: /alta-digital-pyme-quality-guide\.md/i,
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
    /For (Product Owner|Architect)/,
  );
  await page.getByTestId("answer-questions-with-ai").click();
  await expect(page.getByTestId("answer-questions-with-ai")).toHaveCount(0);
  await expect(page.getByTestId("workflow-notice")).toContainText(
    "Answer Clarification completed",
  );
  expect(suggestedQuestionIds.length).toBeGreaterThan(0);
  await expect(clarificationChat).toContainText(
    "Use the source-backed Alta Digital position",
  );
  await expect(page.getByTestId("generate-prd")).toBeEnabled();

  await page.getByTestId("generate-prd").click();
  await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();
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

  await page
    .locator(".workflow-journey")
    .getByRole("button", { name: /Draft & review/ })
    .click();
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
    await expect(page.getByTestId("workflow-notice")).toContainText(
      "Override Blocker completed",
    );
    await expect(heroConfirmation).toHaveCount(0);
  } else if ((await findingConfirmation.count()) > 0) {
    await findingConfirmation.click();
    await expect(page.getByTestId("workflow-notice")).toContainText(
      "Override Blocker completed",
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
    actorDisplayName: "Mariana Lopez, Domain SME",
  });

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
});

test("one approval starts BRD generation from a readiness decision", async ({
  page,
}) => {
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
      expect(request.payload?.actorId).toBe("business-analyst");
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
  await expect(page.getByText(decision)).toBeVisible();
  await expect(page.getByTestId("chat-input")).toHaveCount(0);
  await page.getByTestId("approve-critical-and-continue").click();

  await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();
  await expect(page.getByTestId("page-title")).toHaveText(
    "Alta Digital PyME BRD",
  );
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
