import { expect, test, type Page } from "@playwright/test";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import type { CanonicalProject } from "@/lib/schemas";
import { projectWorkspace } from "@/lib/ux/workspace";
import { calculateQualityReport } from "@/lib/validation/quality-metrics";
import { runDemoAction } from "@/lib/workflow";
import { nextWorkflowAction } from "@/lib/workflow/next-action";

function reviewedProject(): CanonicalProject {
  let project = runDemoAction(createDemoStarterProject(), "analyze-readiness");
  for (const question of [...project.clarificationQuestions].filter(
    (entry) => entry.status === "Open",
  )) {
    project = runDemoAction(project, "answer-clarification", {
      questionId: question.questionId,
      disposition: "Answered",
      response:
        "The accountable owner confirms this fixture decision and its evidence.",
    });
  }
  project = runDemoAction(project, "generate-prd");
  project = runDemoAction(project, "run-validation");
  project = runDemoAction(project, "run-review");
  return runDemoAction(project, "revise-prd");
}

function recordReviewedFixture(project: CanonicalProject) {
  // Model a saved, reviewed document with the requested defect. The tests only
  // read this fixture; they never write it to a project or invent an approval.
  project.prdVersions.at(-1)!.snapshot = structuredClone(project.prd!);
  project.qualityReport = calculateQualityReport(project);
  expect(projectWorkspace(project).quality.status).toBe("reviewed");
  expect(project.prd?.approval).toBeNull();
}

async function showProject(
  page: Page,
  project: CanonicalProject,
  language: "en" | "es",
) {
  const writes: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: {
        correlationId: "corr-quality-navigation-fixture",
        data: { ...project, workspace: projectWorkspace(project) },
      },
    }),
  );
  await page.goto("/?project=demo&view=quality-review");
  await page.getByTestId("interface-language").selectOption(language);
  await expect(page.getByTestId("quality-review-screen")).toBeVisible();
  return { writes, errors };
}

for (const language of ["en", "es"] as const) {
  test(`quality next step opens the exact unsupported requirement in ${language}`, async ({
    page,
  }) => {
    const project = reviewedProject();
    project.reviewFindings = [];
    const requirement = project.prd!.requirements[0]!;
    requirement.sourceReferences = [];
    recordReviewedFixture(project);
    expect(
      nextWorkflowAction(project, projectWorkspace(project)),
    ).toMatchObject({
      kind: "navigate",
      target: { kind: "requirement", id: requirement.requirementId },
    });
    const before = structuredClone(project);
    const { writes, errors } = await showProject(page, project, language);

    await page.getByTestId("workflow-next-step").click();
    await expect(page).toHaveURL(/view=prd-workspace/);
    const target = page.locator(`#requirement-${requirement.requirementId}`);
    await expect(target).toBeVisible();
    await expect(target).toBeFocused();
    await page
      .getByTestId(`edit-requirement-${requirement.requirementId}`)
      .click();
    const editor = page.getByTestId(
      `requirement-editor-${requirement.requirementId}`,
    );
    await expect(editor).toBeVisible();
    await expect(editor.getByRole("textbox")).toHaveValue(
      requirement.requirementStatement,
    );
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
    expect(project).toEqual(before);
  });

  test(`quality next step reopens the same human decision after cancellation in ${language}`, async ({
    page,
  }) => {
    const project = reviewedProject();
    const finding = project.reviewFindings.find(
      (entry) => entry.status === "Open" && entry.humanJudgmentRequired,
    )!;
    expect(finding).toBeTruthy();
    const before = structuredClone(project);
    const { writes, errors } = await showProject(page, project, language);
    const next = page.getByTestId("workflow-next-step");
    const dialog = page.getByTestId("human-finding-dialog");
    for (let attempt = 0; attempt < 2; attempt++) {
      await next.click();
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(finding.findingId);
      await expect(dialog.getByRole("textbox")).toBeEditable();
      await dialog
        .getByRole("button", {
          name: language === "es" ? "Cancelar" : "Cancel",
          exact: true,
        })
        .click();
      await expect(dialog).toHaveCount(0);
    }
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
    expect(project).toEqual(before);
    expect(project.prd?.approval).toBeNull();
  });

  test(`quality next step opens the required section that needs content in ${language}`, async ({
    page,
  }) => {
    const project = reviewedProject();
    project.reviewFindings = [];
    const section = project.prd!.sections.find(
      (entry) => entry.requirementLevel === "Required",
    )!;
    section.content = "";
    section.status = "Empty";
    recordReviewedFixture(project);
    expect(
      nextWorkflowAction(project, projectWorkspace(project)),
    ).toMatchObject({
      kind: "navigate",
      target: { kind: "section", id: section.sectionId },
    });
    const before = structuredClone(project);
    const { writes, errors } = await showProject(page, project, language);

    await page.getByTestId("workflow-next-step").click();
    await expect(page).toHaveURL(/view=prd-workspace/);
    const target = page.locator(`#prd-section-${section.sectionId}`);
    await expect(target).toBeVisible();
    await expect(target).toBeFocused();
    await page.getByTestId(`edit-section-${section.sectionId}`).click();
    await expect(target.getByRole("textbox")).toBeVisible();
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
    expect(project).toEqual(before);
  });

  test(`quality next step explains the remaining score gate in ${language}`, async ({
    page,
  }) => {
    const project = reviewedProject();
    project.reviewFindings = [];
    project.metadata.notes = project.metadata.notes!.replace(
      "Domain Quality Guide threshold: 75",
      "Domain Quality Guide threshold: 100",
    );
    recordReviewedFixture(project);
    const workspace = projectWorkspace(project);
    expect(workspace.quality.score).toBeLessThan(100);
    expect(workspace.approvalReady).toBe(false);
    expect(nextWorkflowAction(project, workspace)).toMatchObject({
      kind: "navigate",
      id: "review-quality",
    });
    const before = structuredClone(project);
    const { writes, errors } = await showProject(page, project, language);

    await page.getByTestId("workflow-next-step").click();
    const requirements = page.getByTestId("quality-approval-requirements");
    await expect(requirements).toBeVisible();
    await expect(requirements).toBeFocused();
    await expect(requirements).toContainText("100");
    if (language === "es") {
      await expect(requirements).not.toContainText(
        "The Domain Quality Guide score",
      );
    }
    await expect(page.getByTestId("approval-dialog")).toHaveCount(0);
    await page.getByTestId("nav-exports").click();
    await expect(page.getByTestId("export-approval-lock")).toBeVisible();
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
    expect(project).toEqual(before);
  });
}
