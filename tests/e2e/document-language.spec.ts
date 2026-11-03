import { expect, test, type APIRequestContext } from "@playwright/test";
import { createDemoProject } from "@/fixtures/demo-project";
import { createSpanishDemoBrd } from "@/fixtures/demo-brd-spanish";
import { projectWorkspace } from "@/lib/ux/workspace";
import { startNewVersion } from "@/lib/workflow/start-new-version";
import { demoIntakeAnswer } from "@/tests/e2e/demo-intake";
import type { CanonicalProject } from "@/lib/schemas";

async function action(
  request: APIRequestContext,
  name: string,
  payload: Record<string, unknown> = {},
) {
  const response = await request.post("/api/projects/demo/actions", {
    data: { action: name, payload },
  });
  expect(response.ok(), `${name}: HTTP ${response.status()}`).toBe(true);
  return (await response.json()).data as CanonicalProject;
}

test("explicit document-language selection generates Spanish prose independently of the interface", async ({
  page,
  request,
}) => {
  await action(request, "RESET_DEMO");
  try {
    const ready = await action(request, "RUN_READINESS");
    for (const question of ready.clarificationQuestions.filter((entry) =>
      ["Open", "Deferred"].includes(entry.status),
    ))
      await action(request, "ANSWER_CLARIFICATION", {
        questionId: question.questionId,
        response: demoIntakeAnswer(question),
        disposition: "Answered",
      });
    const before = (await (await request.get("/api/projects/demo")).json())
      .data as CanonicalProject;
    expect(before.metadata.outputLanguage).toBe("English");
    await page.goto("/?project=demo&view=readiness");
    await expect(page.getByTestId("generate-prd")).toBeEnabled();
    let writes = 0;
    page.on("request", (entry) => {
      if (entry.method() === "POST") writes++;
    });
    await page.getByTestId("interface-language").selectOption("es");
    await expect(page.getByTestId("persona-selector")).toHaveText(
      "Analista de negocio",
    );
    await expect(page.getByTestId("persona-selector")).not.toContainText(
      "simple",
    );
    expect(writes).toBe(0);
    await page.getByTestId("project-output-language").selectOption("Spanish");
    await expect(page.getByTestId("generate-prd")).toBeEnabled();
    await page.getByTestId("interface-language").selectOption("en");
    const generatedResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.request().postDataJSON()?.action === "GENERATE_PRD",
    );
    await page.getByTestId("generate-prd").click();
    const response = await generatedResponse;
    expect(response.ok()).toBe(true);
    const generated = (await response.json()).data as CanonicalProject;
    expect(generated.metadata.outputLanguage).toBe("Spanish");
    expect(generated.prd!.language).toBe("Spanish");
    const spanish = createSpanishDemoBrd();
    expect(
      generated.prd!.requirements.map((entry) => entry.requirementStatement),
    ).toEqual(spanish.requirements.map((entry) => entry.requirementStatement));
    expect(generated.prd!.sections[0]!.content).toBe(
      spanish.sections[0]!.content,
    );
    expect(generated.clarificationAnswers).toEqual(before.clarificationAnswers);
    expect(generated.sources).toEqual(before.sources);
    expect(generated.approvals).toEqual([]);
    expect(generated.modelUsage).toEqual(before.modelUsage);
    await expect(page.getByTestId("prd-workspace-screen")).toBeVisible();
    await expect(page.getByTestId("prd-workspace-screen")).toContainText(
      spanish.requirements[0]!.requirementStatement,
    );
  } finally {
    await action(request, "RESET_DEMO");
  }
});

test("a legacy Spanish-labelled English saved BRD offers an explicit Spanish new version without rewriting history", async ({
  page,
}) => {
  let project = createDemoProject();
  project.metadata.outputLanguage = "Spanish";
  project.prd!.language = "Spanish";
  const before = structuredClone(project);
  const writes: Array<{ action: string; payload: Record<string, unknown> }> =
    [];
  await page.addInitScript(() =>
    localStorage.setItem("specbuilder-interface-language", "es"),
  );
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    }),
  );
  await page.route(/\/api\/projects\/[^/]+\/actions$/, (route) => {
    expect(new URL(route.request().url()).pathname).toBe(
      `/api/projects/${project.metadata.projectId}/actions`,
    );
    const input = route.request().postDataJSON();
    writes.push(input);
    expect(input.action).toBe("START_NEW_VERSION");
    project = startNewVersion(project, input.payload);
    return route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    });
  });
  await page.goto("/?project=demo&view=prd-workspace");
  await expect(page.getByTestId("prd-workspace-screen")).toContainText(
    before.prd!.requirements[0]!.requirementStatement,
  );
  const create = page.getByTestId("create-language-version");
  await expect(create).toHaveText("Cambiar idioma en una nueva versión");
  expect(writes).toEqual([]);
  await create.click();
  const dialog = page.getByTestId("start-version-dialog");
  await expect(dialog.getByRole("textbox").first()).toHaveValue(
    "Cambiar el idioma del BRD a español.",
  );
  await expect(dialog.getByRole("combobox")).toHaveValue("Spanish");
  await expect(dialog.getByRole("combobox")).toBeEnabled();
  expect(project).toEqual(before);
  await dialog
    .getByRole("button", { name: "Iniciar nueva versión", exact: true })
    .click();
  await expect(page.getByTestId("sources-screen")).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(project.metadata.outputLanguage).toBe("Spanish");
  expect(project.prd).toBeNull();
  expect(project.prdVersions).toEqual(before.prdVersions);
  expect(project.approvals).toEqual(before.approvals);
  expect(project.sources).toEqual(before.sources);
  expect(project.intakeArchives.at(-1)!.metadata).toEqual(before.metadata);
});

test("an interface switch while setup save is pending preserves the chosen document language", async ({
  page,
  request,
}) => {
  await page.goto("/?view=project-setup");
  const setup = page.getByTestId("project-setup-screen");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await setup.locator(".guided-onboarding__steps button").nth(5).click();
  await expect(page.getByTestId("onboarding-save-status")).toHaveText(
    "Setup saved. You can return later.",
  );
  let release!: () => void;
  let entered!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const saving = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let holdNextSave = true;
  await page.route("**/api/onboarding/*", async (route) => {
    if (route.request().method() === "PUT" && holdNextSave) {
      holdNextSave = false;
      entered();
      await held;
    }
    await route.continue();
  });
  await setup
    .locator('[name="qualityReviewer"]')
    .fill("Named reviewer during delayed save");
  const creation = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/projects",
  );
  await setup.getByTestId("save-project-setup").click();
  await saving;
  await page.getByTestId("interface-language").selectOption("es");
  release();
  const response = await creation;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({
    outputLanguage: "English",
    onboarding: { outputLanguage: "English" },
  });
  const created = (await response.json()).data;
  try {
    expect(created.metadata.outputLanguage).toBe("English");
  } finally {
    expect(
      (
        await request.delete(`/api/projects/${created.metadata.projectId}`)
      ).ok(),
    ).toBe(true);
  }
});
