import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { defaultOnboardingDraft } from "@/lib/api/onboarding-schema";
import { createOnboardingExample } from "@/lib/ux/onboarding-example";

const storageKey = "specbuilder.onboarding-draft.v1";

test("a fresh editable example completes every setup step without typing or granting approval", async ({
  page,
  request,
}) => {
  const projectCreations: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/projects"
    )
      projectCreations.push(request.url());
  });
  await page.goto("/?view=project-setup");
  const setup = page.getByTestId("project-setup-screen");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await expect(setup.locator('[name="projectName"]')).toHaveValue(
    /Example.*Alta Digital PyME/,
  );
  await expect(
    setup.getByRole("button", {
      name: "Fill empty fields with example",
      exact: true,
    }),
  ).toBeVisible();
  await mkdir("output/playwright/onboarding-example", { recursive: true });
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.screenshot({
      path: `output/playwright/onboarding-example/spec-setup-${width}.png`,
      fullPage: true,
    });
  }
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(setup.locator('[name="outcomes"]')).not.toHaveValue("");
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await setup
    .getByText("Document language and systems context", { exact: true })
    .click();
  await expect(setup.locator('[name="outputLanguage"]')).toHaveValue("English");
  await page.getByTestId("interface-language").selectOption("es");
  await expect(setup.locator('[name="outputLanguage"]')).toHaveValue("English");
  await setup.locator('[name="outputLanguage"]').selectOption("Spanish");
  await expect(setup.locator('[name="outputLanguage"]')).toHaveValue("Spanish");
  await expect(setup.locator('[name="inScope"]')).toHaveValue(
    createOnboardingExample("es").inScope,
  );
  await expect(
    setup.getByRole("button", {
      name: "Completar campos vacíos con el ejemplo",
      exact: true,
    }),
  ).toBeVisible();
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(setup.locator('[name="businessOwner"]')).not.toHaveValue("");
  await expect(setup.locator('[name="productOwner"]')).not.toHaveValue("");
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(setup.locator('[name="sourcePlan"]')).not.toHaveValue("");
  await expect(setup).toContainText("no es evidencia documental");
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(setup.locator('[name="qualityReviewer"]')).not.toHaveValue("");
  await expect(setup.getByTestId("save-project-setup")).toBeEnabled();
  expect(projectCreations).toEqual([]);
  const createdResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/projects",
  );
  await setup.getByTestId("save-project-setup").click();
  const response = await createdResponse;
  expect(response.status()).toBe(201);
  expect(projectCreations).toHaveLength(1);
  const created = (await response.json()).data;
  try {
    await expect(page.getByTestId("sources-screen")).toBeVisible();
    await expect(page.getByTestId("workflow-notice")).toHaveText(
      "Proyecto BRD creado con el conjunto de fuentes de Alta Digital PyME. Añade una fuente propia o continúa.",
    );
    await page.getByTestId("interface-language").selectOption("en");
    await expect(page.getByTestId("workflow-notice")).toHaveText(
      "BRD project created with the Alta Digital PyME source pack. Add your own source or continue.",
    );
    expect(created.metadata.outputLanguage).toBe("Spanish");
    // Demo creation retains its one existing source fixture; the example plan
    // must not create any extra source or promote that fixture's authority.
    expect(created.sources).toHaveLength(1);
    expect(created.sources[0]).toMatchObject({
      filename: "alta-digital-pyme-product-brief.docx",
      authority: "Supporting",
      extractionStatus: "Extracted",
    });
    expect(created.metadata.notes).toContain(
      "Planned sources (not yet uploaded evidence)",
    );
    expect(created.stakeholderInputs).toEqual([]);
    expect(created.approvals).toEqual([]);
    expect(created.clarificationAnswers).toEqual([]);
    expect(created.modelUsage).toEqual([]);
    expect(created.prd).toBeNull();
  } finally {
    expect(
      (
        await request.delete(`/api/projects/${created.metadata.projectId}`)
      ).ok(),
    ).toBeTruthy();
  }
});

test("hydrated Spanish preference initializes every generated setup section in Spanish", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("specbuilder-interface-language", "es"),
  );
  await page.goto("/?view=project-setup");
  const setup = page.getByTestId("project-setup-screen");
  const example = createOnboardingExample("es");
  await expect(page.getByTestId("interface-language")).toHaveValue("es");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await expect(setup.locator('[name="projectName"]')).toHaveValue(example.name);
  await expect(setup.locator('[name="businessProblem"]')).toHaveValue(
    example.businessProblem,
  );
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(setup.locator('[name="outcomes"]')).toHaveValue(
    example.outcomes,
  );
  await expect(setup.locator('[name="targetAudience"]')).toHaveValue(
    example.targetAudience.join("\n"),
  );
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(setup.locator('[name="inScope"]')).toHaveValue(example.inScope);
  await expect(setup.locator('[name="outOfScope"]')).toHaveValue(
    example.outOfScope,
  );
  await setup
    .getByText("Idioma del documento y contexto de sistemas", { exact: true })
    .click();
  await expect(setup.locator('[name="outputLanguage"]')).toHaveValue("Spanish");
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(setup.locator('[name="sourcePlan"]')).toHaveValue(
    example.sourcePlan,
  );
  await setup.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(setup.locator('[name="qualityGuide"]')).toHaveValue(
    example.qualityGuide,
  );
});

test("locale switches update untouched defaults while edited and reloaded text remain literal", async ({
  page,
}) => {
  await page.goto("/?view=project-setup");
  const setup = page.getByTestId("project-setup-screen");
  const language = page.getByTestId("interface-language");
  const english = createOnboardingExample("en");
  const spanish = createOnboardingExample("es");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  // Even a deliberate edit back to the exact original sample becomes human-owned.
  await setup
    .locator('[name="businessProblem"]')
    .fill("Temporary authored text");
  await setup.locator('[name="businessProblem"]').fill(english.businessProblem);
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await setup
    .locator('[name="outcomes"]')
    .fill("My measurable outcome / preserve these words.");
  await language.selectOption("es");
  await expect(setup.locator('[name="outcomes"]')).toHaveValue(
    "My measurable outcome / preserve these words.",
  );
  await expect(setup.locator('[name="targetAudience"]')).toHaveValue(
    spanish.targetAudience.join("\n"),
  );
  await setup.locator(".guided-onboarding__steps button").nth(0).click();
  await expect(setup.locator('[name="projectName"]')).toHaveValue(spanish.name);
  await expect(setup.locator('[name="businessProblem"]')).toHaveValue(
    english.businessProblem,
  );
  await page.getByTestId("nav-dashboard").click();
  await page.getByTestId("nav-project-setup").click();
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await language.selectOption("en");
  await expect(setup.locator('[name="projectName"]')).toHaveValue(english.name);
  await expect(setup.locator('[name="businessProblem"]')).toHaveValue(
    english.businessProblem,
  );
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  await page.reload();
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await language.selectOption("es");
  // A reloaded record has no tab-local generation provenance; never guess ownership.
  await expect(setup.locator('[name="projectName"]')).toHaveValue(english.name);
  await expect(setup.locator('[name="businessProblem"]')).toHaveValue(
    english.businessProblem,
  );
  await setup.locator(".guided-onboarding__steps button").nth(1).click();
  await expect(setup.locator('[name="outcomes"]')).toHaveValue(
    "My measurable outcome / preserve these words.",
  );
});

test("existing saved context remains literal until fill-empty is requested and survives reload and UI language changes", async ({
  page,
  request,
}) => {
  const draftId = randomUUID();
  const savedDraft = {
    ...structuredClone(defaultOnboardingDraft),
    name: "My existing initiative / keep exactly",
    product: "My original product",
    outcomes: "My original outcome",
    outputLanguage: "Spanish" as const,
    riskClassification: "Critical" as const,
    qualityThreshold: 91,
    stakeholders: [{ name: "Lucía original", role: "Architect" as const }],
  };
  expect(
    (
      await request.put(`/api/onboarding/${draftId}`, {
        data: { draft: savedDraft, expectedRevision: null },
      })
    ).ok(),
  ).toBeTruthy();
  await page.addInitScript(({ key, id }) => localStorage.setItem(key, id), {
    key: storageKey,
    id: draftId,
  });
  await page.goto("/?view=project-setup");
  const setup = page.getByTestId("project-setup-screen");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await expect(setup.locator('[name="projectName"]')).toHaveValue(
    savedDraft.name,
  );
  await expect(setup.locator('[name="businessProblem"]')).toHaveValue("");
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  const before = (
    await (await request.get(`/api/onboarding/${draftId}`)).json()
  ).data.draft;
  expect(before).toEqual(savedDraft);
  await setup
    .getByRole("button", {
      name: "Fill empty fields with example",
      exact: true,
    })
    .click();
  await expect(setup.locator('[name="businessProblem"]')).not.toHaveValue("");
  await expect(setup.locator('[name="projectName"]')).toHaveValue(
    savedDraft.name,
  );
  await expect(setup.locator('[name="product"]')).toHaveValue(
    savedDraft.product,
  );
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  await page.getByTestId("interface-language").selectOption("es");
  await page.reload();
  await expect(setup.locator('[name="projectName"]')).toHaveValue(
    savedDraft.name,
  );
  await expect(
    setup.getByRole("button", {
      name: "Completar campos vacíos con el ejemplo",
      exact: true,
    }),
  ).toBeVisible();
  const after = (await (await request.get(`/api/onboarding/${draftId}`)).json())
    .data.draft;
  expect(after).toMatchObject({
    name: savedDraft.name,
    product: savedDraft.product,
    outcomes: savedDraft.outcomes,
    outputLanguage: "Spanish",
    riskClassification: "Critical",
    qualityThreshold: 91,
    stakeholders: savedDraft.stakeholders,
  });
  expect(after.businessProblem.trim()).not.toBe("");
  expect(after.step).toBe("problem");
});
