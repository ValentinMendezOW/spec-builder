import { expect, test } from "@playwright/test";

import { createDemoProject } from "@/fixtures/demo-project";

test.beforeEach(async ({ request }) => {
  expect(
    (
      await request.post("/api/projects/demo/actions", {
        data: { action: "RESET_DEMO", payload: {} },
      })
    ).ok(),
  ).toBeTruthy();
});

for (const speechMode of ["unsupported", "denied"] as const) {
  test(`voice ${speechMode} keeps written input usable`, async ({ page }) => {
    await page.addInitScript((mode) => {
      Object.defineProperty(window, "webkitSpeechRecognition", {
        value: undefined,
        configurable: true,
      });
      if (mode === "unsupported") {
        Object.defineProperty(window, "SpeechRecognition", {
          value: undefined,
          configurable: true,
        });
        return;
      }
      class SpeechRecognition {
        lang = "en-US";
        continuous = false;
        interimResults = false;
        onresult = null;
        onerror: ((event: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          window.setTimeout(() => {
            this.onerror?.({ error: "not-allowed" });
            this.onend?.();
          }, 0);
        }
        stop() {
          this.onend?.();
        }
        abort() {}
      }
      Object.defineProperty(window, "SpeechRecognition", {
        value: SpeechRecognition,
        configurable: true,
      });
    }, speechMode);
    await page.goto("/");
    await page.getByTestId("nav-project-setup").click();
    const voice = page.locator(".form-main .voice-input").first();
    await voice.locator(":scope > summary").click();
    if (speechMode === "unsupported") {
      await expect(voice).toContainText(
        "Voice input is unavailable in this browser",
      );
      await expect(
        voice.getByRole("button", { name: "Start recording" }),
      ).toHaveCount(0);
    } else {
      await expect(voice).toContainText("uses its speech service");
      await voice.getByRole("button", { name: "Start recording" }).click();
      await expect(voice.getByRole("alert")).toContainText(
        "Microphone access was declined",
      );
      await expect(
        voice.getByRole("button", { name: "Start recording" }),
      ).toBeEnabled();
    }
    await page
      .getByRole("textbox", { name: "Notes", exact: true })
      .fill(
        "Written project context remains available after the voice fallback.",
      );
    await expect(
      page.getByRole("textbox", { name: "Notes", exact: true }),
    ).toHaveValue(
      "Written project context remains available after the voice fallback.",
    );
    await expect(voice.getByLabel("Review voice transcript")).toHaveCount(0);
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
