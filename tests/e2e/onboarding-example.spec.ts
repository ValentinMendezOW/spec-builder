import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { defaultOnboardingDraft } from "@/lib/api/onboarding-schema";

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
  const originalScope = await setup.locator('[name="inScope"]').inputValue();
  await page.getByTestId("interface-language").selectOption("es");
  await expect(setup.locator('[name="outputLanguage"]')).toHaveValue("English");
  await expect(setup.locator('[name="inScope"]')).toHaveValue(originalScope);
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
    expect(created.metadata.outputLanguage).toBe("English");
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
