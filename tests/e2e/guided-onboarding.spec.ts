import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { defaultOnboardingDraft } from "@/lib/api/onboarding-schema";
import { createOnboardingExample } from "@/lib/ux/onboarding-example";

const onboardingStorageKey = "specbuilder.onboarding-draft.v1";

test("guided setup resumes persisted context and keeps document language independent of the header selector", async ({
  page,
  request,
}) => {
  await page.goto("/?view=project-setup");
  const setup = page.getByTestId("project-setup-screen");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await setup.locator('[name="projectName"]').clear();
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(setup.getByRole("alert")).toContainText("required");
  await expect(setup.locator('[name="projectName"]')).toBeFocused();
  const projectName = `Guided continuity ${Date.now()}`;
  await setup.locator('[name="projectName"]').fill(projectName);
  await setup.locator('[name="product"]').fill("Shared dossier");
  await setup.locator('[name="businessDomain"]').fill("Digital onboarding");
  await setup
    .locator('[name="businessProblem"]')
    .fill("Customers upload the same documents after switching channels.");
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    setup.getByRole("heading", { name: "Outcomes", exact: true }),
  ).toBeFocused();
  await setup
    .locator('[name="outcomes"]')
    .fill(
      "Reduce repeated uploads. Confirm the current baseline and target during discovery.",
    );
  await setup
    .locator('[name="targetAudience"]')
    .fill("Applicants\nOperations reviewers");
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await setup
    .locator('[name="inScope"]')
    .fill(
      "Mobile and web onboarding, document validation, and exception handoff.",
    );
  await setup
    .locator('[name="outOfScope"]')
    .fill("Branch onboarding remains an open product-owner decision.");
  await setup
    .getByText("Document language and systems context", { exact: true })
    .click();
  await expect(setup.locator('[name="outputLanguage"]')).toBeEnabled();
  await expect(setup.locator('[name="outputLanguage"]')).toHaveValue("English");
  await setup.locator('[name="outputLanguage"]').selectOption("Spanish");
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  // Leave before the autosave debounce: unmount must flush and resumption must await it.
  await setup
    .locator('[name="outOfScope"]')
    .fill(
      "Branch onboarding remains an open product-owner decision. Confirm release ownership.",
    );
  await page.getByTestId("nav-dashboard").click();
  await page.getByTestId("nav-project-setup").click();
  await expect(setup.locator('[name="inScope"]')).toHaveValue(
    /Mobile and web onboarding/,
  );
  await expect(setup.locator('[name="outOfScope"]')).toHaveValue(
    /Confirm release ownership/,
  );
  await page.getByTestId("interface-language").selectOption("es");
  await page.reload();
  await expect(page.getByTestId("interface-language")).toHaveValue("es");
  await expect(
    setup.getByRole("heading", { name: "Alcance", exact: true }),
  ).toBeVisible();
  await setup
    .getByText("Idioma del documento y contexto de sistemas", { exact: true })
    .click();
  await expect(setup.locator('[name="outputLanguage"]')).toHaveValue("Spanish");
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await setup.locator('[name="businessOwner"]').fill("Ana Sponsor");
  await setup.locator('[name="productOwner"]').fill("Luis Product");
  await setup
    .getByRole("button", { name: "Añadir un colaborador", exact: true })
    .click();
  await setup
    .getByLabel("Nombre del colaborador 1", { exact: true })
    .fill("Marta Risk");
  await setup
    .getByLabel("Rol del colaborador 1", { exact: true })
    .selectOption("Risk or Control Reviewer");
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await setup
    .locator('[name="sourcePlan"]')
    .fill("Controls memo to upload and a pending risk-owner decision.");
  await expect(setup).toContainText("no es evidencia documental");
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await setup
    .locator('[name="qualityGuide"]')
    .fill("Scope clarity, testable requirements, and confirmed controls.");
  await setup.locator('[name="qualityReviewer"]').fill("Marta Risk");
  await setup.locator('[name="qualityThreshold"]').fill("80");
  await page.getByTestId("interface-language").selectOption("en");
  await expect(setup.locator('[name="qualityGuide"]')).toHaveValue(
    "Scope clarity, testable requirements, and confirmed controls.",
  );
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  const browserStorage = await page.evaluate(() =>
    Object.fromEntries(Object.entries(localStorage)),
  );
  expect(browserStorage[onboardingStorageKey]).toMatch(/^[0-9a-f-]{36}$/);
  expect(JSON.stringify(browserStorage)).not.toContain(projectName);
  const saved = await request.get(
    `/api/onboarding/${browserStorage[onboardingStorageKey]}`,
  );
  expect(saved.ok()).toBeTruthy();
  expect((await saved.json()).data.draft).toMatchObject({
    step: "quality",
    name: projectName,
    outputLanguage: "Spanish",
    qualityThreshold: 80,
  });
  const accessibility = await new AxeBuilder({ page })
    .include(".guided-onboarding")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(accessibility.violations).toEqual([]);

  const createdResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/projects",
  );
  await setup.getByTestId("save-project-setup").click();
  const response = await createdResponse;
  expect(response.status()).toBe(201);
  const created = (await response.json()).data;
  try {
    await expect(page.getByTestId("sources-screen")).toBeVisible();
    expect(created.metadata).toMatchObject({
      name: projectName,
      outputLanguage: "Spanish",
      businessOwner: "Ana Sponsor",
    });
    expect(created.metadata.notes).toContain(
      "Planned sources (not yet uploaded evidence)",
    );
    expect(created.metadata.scopeNotes).toContain(
      "Branch onboarding remains an open product-owner decision.",
    );
    expect(created.stakeholderInputs).toContainEqual(
      expect.objectContaining({
        name: "Marta Risk",
        inputStatus: "Pending",
        response: "",
      }),
    );
    expect(created.approvals).toEqual([]);
    expect(created.modelUsage).toEqual([]);
    expect(created.prd).toBeNull();
    expect(created.clarificationAnswers).toEqual([]);
    expect(
      await page.evaluate(
        (key) => localStorage.getItem(key),
        onboardingStorageKey,
      ),
    ).toBeNull();
  } finally {
    expect(
      (
        await request.delete(`/api/projects/${created.metadata.projectId}`)
      ).ok(),
    ).toBeTruthy();
  }
});

test("a stale setup save preserves typed input and requires explicit conflict recovery", async ({
  page,
  request,
}) => {
  await page.goto("/?view=project-setup");
  const setup = page.getByTestId("project-setup-screen");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  const draftId = await page.evaluate(
    (key) => localStorage.getItem(key),
    onboardingStorageKey,
  );
  const response = await request.get(`/api/onboarding/${draftId}`);
  const saved = (await response.json()).data;
  const remoteDraft = {
    ...defaultOnboardingDraft,
    name: "Saved in another tab",
  };
  expect(
    (
      await request.put(`/api/onboarding/${draftId}`, {
        data: { draft: remoteDraft, expectedRevision: saved.revision },
      })
    ).ok(),
  ).toBeTruthy();
  await setup.locator('[name="projectName"]').fill("My typed local context");
  await expect(page.getByTestId("onboarding-save-status")).toContainText(
    "changed in another tab",
  );
  await expect(setup.locator('[name="projectName"]')).toHaveValue(
    "My typed local context",
  );
  await expect(
    setup.getByRole("button", { name: "Continue", exact: true }),
  ).toBeDisabled();
  await setup
    .getByRole("button", { name: "Load saved setup", exact: true })
    .click();
  await expect(setup.locator('[name="projectName"]')).toHaveValue(
    "Saved in another tab",
  );
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
});

test("failed autosave retains typed context across internal navigation and can retry", async ({
  page,
}) => {
  await page.goto("/?view=project-setup");
  const setup = page.getByTestId("project-setup-screen");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  let failSaving = true;
  let failLoading = false;
  await page.route("**/api/onboarding/*", async (route) => {
    if (
      (route.request().method() === "PUT" && failSaving) ||
      (route.request().method() === "GET" && failLoading)
    ) {
      await route.fulfill({
        status: 503,
        json: {
          error: { code: "UNAVAILABLE", message: "Temporarily unavailable" },
        },
      });
    } else await route.continue();
  });
  await setup
    .locator('[name="projectName"]')
    .fill("Keep my typed context during this outage");
  await setup
    .locator('[name="businessProblem"]')
    .fill(
      "My problem statement must survive internal navigation after a failed save.",
    );
  await expect(page.getByTestId("onboarding-save-status")).toContainText(
    "could not be saved",
  );
  failLoading = true;
  await page.getByTestId("nav-dashboard").click();
  await page.getByTestId("nav-project-setup").click();
  await expect(setup.locator('[name="projectName"]')).toHaveValue(
    "Keep my typed context during this outage",
  );
  await expect(setup.locator('[name="businessProblem"]')).toHaveValue(
    "My problem statement must survive internal navigation after a failed save.",
  );
  await page.getByTestId("interface-language").selectOption("es");
  await expect(setup.locator('[name="businessDomain"]')).toHaveValue(
    createOnboardingExample("es").businessDomain,
  );
  await expect(setup.locator('[name="projectName"]')).toHaveValue(
    "Keep my typed context during this outage",
  );
  await page.getByTestId("interface-language").selectOption("en");
  await expect(page.getByTestId("onboarding-save-status")).toContainText(
    "could not be saved",
  );
  const stored = await page.evaluate(() =>
    JSON.stringify(Object.fromEntries(Object.entries(localStorage))),
  );
  expect(stored).not.toContain("Keep my typed context");
  failSaving = false;
  failLoading = false;
  await setup
    .getByRole("button", { name: "Retry saving", exact: true })
    .click();
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  await page.reload();
  await expect(setup.locator('[name="businessProblem"]')).toHaveValue(
    "My problem statement must survive internal navigation after a failed save.",
  );
});
