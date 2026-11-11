import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import type { CanonicalProject } from "@/lib/schemas";
import { projectWorkspace } from "@/lib/ux/workspace";
import { demoAgentTranslation } from "@/lib/i18n/agent-translation-demo";

async function readOnlyProject(page: Page, project: CanonicalProject) {
  await page.route(/\/api\/projects\/[^/]+$/, (route) =>
    route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    }),
  );
}

for (const language of ["en", "es"] as const) {
  test(`stage selection in ${language} persists without changing actual progress or approval`, async ({
    page,
  }) => {
    const project = createDemoProject();
    const before = structuredClone(project);
    const workspace = projectWorkspace(project);
    await readOnlyProject(page, project);
    const writes: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") writes.push(request.url());
    });
    await page.goto("/?project=demo&view=dashboard");
    await page.getByTestId("interface-language").selectOption(language);
    const progress = page.getByTestId("persisted-workflow-progress");
    await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
    for (const stage of workspace.stages) {
      const button = page.getByTestId(`workspace-stage-${stage.id}`);
      await button.click();
      await expect(button).toHaveAttribute("aria-current", "page");
      await expect(
        progress.locator('ol button[aria-current="page"]'),
      ).toHaveCount(1);
      await expect(progress).toHaveAttribute(
        "data-current-stage",
        workspace.currentStage,
      );
      for (const item of workspace.stages)
        await expect(
          page.getByTestId(`workspace-stage-${item.id}`),
        ).toHaveAttribute("data-status", item.status);
      await expect(page).toHaveURL(new RegExp(`stage=${stage.id}`));
      if (stage.id === "approval") {
        await page.reload();
        await page
          .getByTestId("workflow-gaps")
          .locator(":scope > summary")
          .click();
        await expect(button).toHaveAttribute("aria-current", "page");
        await expect(page).toHaveURL(/view=quality-review&stage=approval/);
        const colors = await button.evaluate((el) => ({
          background: getComputedStyle(el).backgroundColor,
          border: getComputedStyle(el).borderTopColor,
        }));
        expect(colors.background).not.toBe("rgba(0, 0, 0, 0)");
        expect(colors.border).not.toBe("rgba(0, 0, 0, 0)");
        await mkdir(".runtime/navigation-selection-review", {
          recursive: true,
        });
        await page.screenshot({
          path: `.runtime/navigation-selection-review/approval-${language}.png`,
        });
      }
    }
    await expect(page.getByTestId("export-approval-lock")).toBeVisible();
    expect(writes).toEqual([]);
    expect(project).toEqual(before);
  });
}

test("drafting stays selected while its prerequisites are shown, including after reload", async ({
  page,
}) => {
  const project = createDemoStarterProject();
  await readOnlyProject(page, project);
  await page.goto("/?project=demo&view=dashboard");
  await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
  await page.getByTestId("workspace-stage-drafting").click();
  await expect(page.getByTestId("readiness-screen")).toBeVisible();
  await expect(page.getByTestId("workspace-stage-drafting")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByTestId("persisted-workflow-progress")).toHaveAttribute(
    "data-current-stage",
    "discovery",
  );
  await page.reload();
  await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
  await expect(page.getByTestId("workspace-stage-drafting")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.getByTestId("workspace-stage-discovery").press("Enter");
  await expect(page.getByTestId("workspace-stage-discovery")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    page.getByTestId("workspace-stage-drafting"),
  ).not.toHaveAttribute("aria-current", "page");
});

test("same-language agent text has no redundant translation button and foreign text retains its original", async ({
  page,
}) => {
  const project = createDemoProject();
  const question = project.clarificationQuestions.find(
    (q) => q.questionId === "cq-retention",
  )!;
  const english = question.question;
  question.question = demoAgentTranslation(english, "es")!;
  const before = structuredClone(project);
  // Document output remains English: it must never decide the question's language.
  expect(project.metadata.outputLanguage).toBe("English");
  await readOnlyProject(page, project);
  let calls = 0;
  await page.route("**/display-translation", async (route) => {
    calls++;
    const body = route.request().postDataJSON();
    expect(body).toEqual({
      locator: { kind: "question", id: question.questionId, field: "question" },
      targetLanguage: "en",
      expectedHash: createHash("sha256")
        .update(question.question)
        .digest("hex"),
    });
    await route.fulfill({
      json: {
        data: {
          text: english,
          originalText: question.question,
          targetLanguage: "en",
          originalHash: body.expectedHash,
          mode: "demo",
          model: "offline-curated-translation",
          generatedAt: "2026-11-04T12:00:00.000Z",
        },
      },
    });
  });
  await page.goto("/?project=demo&view=readiness");
  const locale = page.getByTestId("interface-language");
  await locale.selectOption("es");
  const current = page.locator(`#current-clarification-${question.questionId}`);
  const prose = current.getByTestId(
    `agent-translation-question-${question.questionId}-question`,
  );
  const rationale = current.getByTestId(
    `agent-translation-question-${question.questionId}-rationale`,
  );
  await expect(prose).toContainText(question.question);
  await expect(prose.getByRole("button")).toHaveCount(0);
  await expect(
    rationale.getByRole("button", { name: "Traducir al español", exact: true }),
  ).toBeVisible();
  expect(calls).toBe(0);
  await locale.selectOption("en");
  await expect(rationale.getByRole("button")).toHaveCount(0);
  await prose
    .getByRole("button", { name: "Translate to English", exact: true })
    .click();
  await expect(prose).toContainText(english);
  await prose
    .getByRole("button", { name: "Show original", exact: true })
    .click();
  await expect(prose).toContainText(question.question);
  await prose
    .getByRole("button", { name: "Show translation", exact: true })
    .click();
  await expect(prose).toContainText(english);
  await locale.selectOption("es");
  await expect(prose).toContainText(question.question);
  await expect(prose.getByRole("button")).toHaveCount(0);
  await locale.selectOption("en");
  await expect(
    prose.getByRole("button", { name: "Show original", exact: true }),
  ).toBeVisible();
  expect(calls).toBe(1);
  expect(project).toEqual(before);
});
