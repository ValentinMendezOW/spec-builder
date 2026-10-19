import { expect, test, type Page } from "@playwright/test";

import { createDemoProject } from "@/fixtures/demo-project";

type VoiceActivity = {
  speechApiReads: number;
  recognizersCreated: number;
  recognitionStarts: number;
  microphoneRequests: number;
};

async function monitorPausedVoice(page: Page, supported = true) {
  await page.addInitScript((hasSpeechSupport) => {
    const activity = {
      speechApiReads: 0,
      recognizersCreated: 0,
      recognitionStarts: 0,
      microphoneRequests: 0,
    };
    Object.defineProperty(window, "__pausedVoiceActivity", {
      value: activity,
      configurable: true,
    });
    class SpeechRecognition {
      lang = "en-US";
      continuous = false;
      interimResults = false;
      onresult = null;
      onerror = null;
      onend = null;
      constructor() {
        activity.recognizersCreated++;
      }
      start() {
        activity.recognitionStarts++;
      }
      stop() {}
      abort() {}
    }
    // Supported APIs must remain entirely untouched while the feature is paused.
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
      Object.defineProperty(window, name, {
        configurable: true,
        get() {
          activity.speechApiReads++;
          return hasSpeechSupport ? SpeechRecognition : undefined;
        },
      });
    }
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        async getUserMedia() {
          activity.microphoneRequests++;
          return new MediaStream();
        },
      },
    });
  }, supported);
}

async function expectVoicePaused(page: Page) {
  await expect(page.locator(".voice-input")).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /^(Start recording|Use reviewed transcript)$/,
    }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Review voice transcript")).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as Window & { __pausedVoiceActivity?: VoiceActivity })
          .__pausedVoiceActivity,
    ),
  ).toEqual({
    speechApiReads: 0,
    recognizersCreated: 0,
    recognitionStarts: 0,
    microphoneRequests: 0,
  });
}

test.beforeEach(async ({ request }) => {
  expect(
    (
      await request.post("/api/projects/demo/actions", {
        data: { action: "RESET_DEMO", payload: {} },
      })
    ).ok(),
  ).toBeTruthy();
});

for (const speechMode of ["supported", "unsupported"] as const) {
  test(`paused voice does not initialize ${speechMode} speech APIs and written forms remain usable`, async ({
    page,
  }) => {
    await monitorPausedVoice(page, speechMode === "supported");
    // The dialog belongs to draft review; RESET_DEMO starts at intake.
    const project = createDemoProject();
    await page.route(/\/api\/projects\/demo$/, (route) =>
      route.fulfill({ json: { data: project } }),
    );
    const actions: unknown[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/actions"))
        actions.push(request.postDataJSON());
    });
    await page.goto("/");
    await page.getByTestId("nav-project-setup").click();
    await expectVoicePaused(page);
    const notes = page.getByRole("textbox", {
      name: /^What problem needs to be solved\?/,
    });
    await notes.fill(
      "Written project context remains available while voice is paused.",
    );
    await expect(notes).toHaveValue(
      "Written project context remains available while voice is paused.",
    );
    expect(actions).toEqual([]);

    await page.getByTestId("nav-prd-workspace").click();
    await page.getByTestId("start-new-version").click();
    const dialog = page.getByTestId("start-version-dialog");
    await expect(dialog).toBeVisible();
    await expectVoicePaused(page);
    const start = dialog.getByRole("button", {
      name: "Start new version",
      exact: true,
    });
    await expect(start).toBeDisabled();
    await dialog
      .getByRole("textbox", { name: "Reason for this version", exact: true })
      .fill("Clarify written operations decisions for the next version.");
    await dialog
      .getByRole("textbox", { name: "Scope for the next version", exact: true })
      .fill(
        "Keep the agreed pilot scope and review the written case-owner decision.",
      );
    await expect(start).toBeEnabled();
    expect(actions).toEqual([]);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(actions).toEqual([]);
    await expectVoicePaused(page);
  });
}

test("draft history remains readable while all export controls explain the server approval gate", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByTestId("nav-exports").click();
  await expect(page.getByTestId("export-approval-lock")).toContainText(
    "Approve the current document version",
  );
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(0);
  const downloads = page
    .getByTestId("exports-list")
    .getByRole("button", { name: /^Download/ });
  expect(await downloads.count()).toBeGreaterThan(0);
  for (const button of await downloads.all())
    await expect(button).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Print export manifest" }),
  ).toBeDisabled();
  expect(
    (await request.get("/api/projects/demo/exports/prd-docx")).status(),
  ).toBe(403);
  await page.getByTestId("nav-run-history").click();
  await expect(page.getByTestId("version-history")).toBeVisible();
  await expect(page.getByTestId("metrics-dashboard")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Download metrics" }),
  ).toBeDisabled();
  await expect(page.getByTestId("metrics-approval-lock")).toContainText(
    "You can inspect saved drafts and metrics here",
  );
  expect((await request.get("/api/projects/demo/versions")).ok()).toBeTruthy();
  expect((await request.get("/api/projects/demo/metrics")).ok()).toBeTruthy();
});

test("complete draft numbers sections by displayed position for one-based template order", async ({
  page,
}) => {
  const project = createDemoProject();
  const orderedSections = project.prd!.sections.map((section, index) => ({
    ...section,
    order: index + 1,
  }));
  project.prd!.sections = [...orderedSections].reverse();
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({ json: { data: project } }),
  );
  await page.goto("/");
  await page.getByTestId("nav-prd-workspace").click();
  const document = page.getByTestId("actual-prd-document");
  const sectionCount = orderedSections.length;
  expect(sectionCount).toBe(22);
  await expect(
    document.locator(".prd-section-heading > div > .eyebrow"),
  ).toHaveText(
    orderedSections.map(
      (_, index) => `SECTION ${index + 1} OF ${sectionCount}`,
    ),
  );
  await expect(document.locator(".prd-section-heading h2")).toHaveText(
    orderedSections.map((section) => section.title),
  );
});

test("evidence drawer includes findings for every affected requirement and the selected section", async ({
  page,
}) => {
  const project = createDemoProject();
  const prd = project.prd!;
  const firstRequirement = prd.requirements[0]!;
  const selectedRequirement = prd.requirements.find(
    (requirement) =>
      requirement.requirementId !== firstRequirement.requirementId &&
      requirement.sourceReferences.some((reference) =>
        project.sources.some(
          (source) =>
            source.documentId === reference.documentId &&
            source.chunks.some((chunk) => chunk.chunkId === reference.chunkId),
        ),
      ) &&
      prd.sections.some(
        (section, index) =>
          index > 0 &&
          section.requirementIds.includes(requirement.requirementId),
      ),
  )!;
  expect(selectedRequirement).toBeDefined();
  const selectedSection = prd.sections.find((section) =>
    section.requirementIds.includes(selectedRequirement.requirementId),
  )!;
  const prototypeFinding = project.reviewFindings[0]!;
  project.reviewFindings = [
    {
      ...prototypeFinding,
      findingId: "cross-requirement-review",
      category: "Cross requirement conflict",
      affectedSection: "Unrelated section",
      affectedRequirementIds: [
        firstRequirement.requirementId,
        selectedRequirement.requirementId,
      ],
      explanation:
        "Both requirements need a contributor decision against their source evidence.",
      status: "Open",
    },
    {
      ...prototypeFinding,
      findingId: "selected-section-review",
      category: "Section scope decision",
      affectedSection: selectedSection.title,
      affectedRequirementIds: [],
      explanation: "The selected section has an unresolved boundary to review.",
      status: "Open",
    },
  ];
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: {
        data: {
          ...project,
          currentExportApproval: {
            allowed: false,
            reason:
              "The current document must pass its named review before export.",
          },
        },
      },
    }),
  );
  await page.goto("/");
  await page.getByTestId("nav-prd-workspace").click();
  await page
    .locator(
      `[id="requirement-${selectedRequirement.requirementId}"] .citation-list button`,
    )
    .first()
    .click();
  const drawer = page.getByRole("complementary", {
    name: "Source evidence and review details",
  });
  await expect(drawer).toBeVisible();
  await expect(drawer.locator(".evidence-quote blockquote")).toBeVisible();
  await drawer.getByRole("button", { name: /^Findings/ }).click();
  await expect(drawer.locator(".drawer-finding")).toHaveCount(2);
  await expect(drawer).toContainText("Cross requirement conflict");
  await expect(drawer).toContainText("Section scope decision");
  await drawer
    .getByRole("button", { name: "Open in quality review" })
    .first()
    .click();
  await expect(
    page.locator('[id="finding-cross-requirement-review"]'),
  ).toBeFocused();
});

test("an approved status cannot enable downloads when the server detects a changed snapshot", async ({
  page,
}) => {
  const project = createDemoProject();
  project.prd!.status = "Approved";
  const reason =
    "The current document differs from its approved version snapshot. Review and approve the changed version first.";
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: {
        data: { ...project, currentExportApproval: { allowed: false, reason } },
      },
    }),
  );
  await page.goto("/");
  await page.getByTestId("nav-exports").click();
  await expect(page.getByTestId("export-approval-lock")).toContainText(reason);
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Download BRD in DOCX", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Print export manifest" }),
  ).toBeDisabled();
  await page.getByTestId("nav-run-history").click();
  await expect(page.getByTestId("version-history")).toContainText(
    "BRD versions & changes",
  );
  await expect(
    page.getByRole("button", { name: "Download metrics" }),
  ).toBeDisabled();
  await expect(page.getByTestId("metrics-approval-lock")).toContainText(reason);
});
