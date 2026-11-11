import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import type { CanonicalProject } from "@/lib/schemas";
import { projectWorkspace } from "@/lib/ux/workspace";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import { startNewVersion } from "@/lib/workflow/start-new-version";
import { runDemoAction } from "@/lib/workflow";

async function readOnlyProject(page: Page, project: () => CanonicalProject) {
  await page.route(/\/api\/projects\/[^/]+$/, (route) => {
    const current = project();
    return route.fulfill({
      json: {
        data: {
          ...current,
          workspace: projectWorkspace(current),
          currentExportApproval: evaluateCanonicalExportApproval(current),
        },
      },
    });
  });
}

function readyProject() {
  let project = runDemoAction(createDemoStarterProject(), "analyze-readiness");
  for (const question of project.clarificationQuestions.filter(
    (entry) => entry.status === "Open",
  )) {
    project = runDemoAction(project, "answer-clarification", {
      questionId: question.questionId,
      disposition: "Answered",
      response:
        "The accountable contributor confirms this decision and its evidence.",
    });
  }
  return project;
}

test("ready means ready to draft; browsing phases and localized analysis exports performs no work", async ({
  page,
}) => {
  const project = readyProject();
  const before = structuredClone(project);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD"].includes(request.method())) writes.push(request.url());
  });
  await readOnlyProject(page, () => project);
  await page.goto("/?project=demo&view=dashboard");
  const phases = page.getByTestId("persisted-workflow-progress");
  await expect(phases.getByRole("progressbar")).toHaveAttribute("value", "1");
  await expect(phases).toContainText("Step 2 of 5 / Drafting");
  await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
  const stages = page
    .getByTestId("persisted-workflow-progress")
    .locator("ol button");
  await expect(stages.nth(0)).toHaveAttribute("data-status", "complete");
  await expect(stages.nth(1)).toHaveAttribute("data-status", "current");
  await expect(stages.nth(3)).toHaveAttribute("data-status", "upcoming");
  await page.getByTestId("workspace-stage-drafting").click();
  await expect(page.getByTestId("readiness-screen")).toBeVisible();
  await expect(page.getByTestId("generate-prd")).toBeEnabled();
  await page.getByTestId("nav-exports").click();
  await expect(page.getByTestId("workspace-stage-export")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(phases).toHaveAttribute("data-current-stage", "drafting");
  const list = page.getByTestId("exports-list");
  await page
    .getByRole("textbox", { name: "Find an export" })
    .fill("ANALYSIS DOCUMENT");
  await expect(list.locator(".export-row")).toHaveCount(2);
  await expect(
    list.getByRole("heading", { name: "Analysis Document", exact: true }),
  ).toHaveCount(2);
  await expect(
    list.getByRole("button", {
      name: "Download Analysis Document DOCX",
      exact: true,
    }),
  ).toBeDisabled();
  await expect(
    list.getByRole("button", {
      name: "Download Analysis Document PDF",
      exact: true,
    }),
  ).toBeDisabled();
  await page.getByTestId("interface-language").selectOption("es");
  await page
    .getByRole("textbox", { name: "Buscar una exportación" })
    .fill("DOCUMENTO DE ANALISIS");
  await expect(list.locator(".export-row")).toHaveCount(2);
  await expect(
    list.getByRole("heading", { name: "Documento de Análisis", exact: true }),
  ).toHaveCount(2);
  await expect(list).not.toContainText("Analysis Document");
  await expect(phases).toContainText("Paso 2 de 5 / Redacción");
  await expect(phases).not.toContainText("Step 2 of 5 / Drafting");
  await page.reload();
  await expect(page.getByTestId("interface-language")).toHaveValue("es");
  await expect(phases).toContainText("Paso 2 de 5 / Redacción");
  await page.getByTestId("interface-language").selectOption("en");
  await page
    .getByRole("textbox", { name: "Find an export" })
    .fill("analysis document");
  await expect(
    list.getByRole("heading", { name: "Analysis Document", exact: true }),
  ).toHaveCount(2);
  expect(writes).toEqual([]);
  expect(project).toEqual(before);
});

test("gap links open the recorded participant and source while keeping current and viewed phases distinct", async ({
  page,
}) => {
  const project = createDemoProject();
  const question = project.clarificationQuestions.find(
    (entry) => entry.status === "Open",
  )!;
  const source = project.sources.find(
    (entry) => entry.included && entry.chunks.length,
  )!;
  const chunk = source.chunks[0]!;
  const participant = {
    stakeholderId: "stakeholder-test-owner",
    name: "Recorded owner",
    targetRole: question.targetRole,
    inputStatus: "Pending" as const,
    response: "",
    updatedAt: project.metadata.updatedAt,
  };
  project.stakeholderInputs = [participant];
  question.stakeholderId = participant.stakeholderId;
  question.sourceReferences = [
    {
      documentId: source.documentId,
      chunkId: chunk.chunkId,
      shortEvidenceSnippet: chunk.text.slice(0, 100),
      sourceAuthority: source.authority,
      pageNumber: chunk.pageNumber,
      sectionHeading: chunk.sectionHeading,
    },
  ];
  const before = structuredClone(project);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD"].includes(request.method())) writes.push(request.url());
  });
  await readOnlyProject(page, () => project);
  await page.goto("/?project=demo&view=dashboard");
  await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
  await page.getByTestId("workspace-stage-discovery").click();
  await expect(page.getByTestId("workspace-stage-discovery")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByTestId("persisted-workflow-progress")).toHaveAttribute(
    "data-current-stage",
    "quality",
  );
  const gaps = page.getByTestId("workflow-gaps");
  const entry = gaps.locator("li").filter({
    has: page.getByRole("button", { name: question.question, exact: true }),
  });
  await expect(entry).toContainText(
    "Requested from: Recorded owner / Product Owner",
  );
  await entry
    .getByRole("button", { name: "View recorded contribution", exact: true })
    .click();
  await expect(
    page.locator(`#stakeholder-${participant.stakeholderId}`),
  ).toBeFocused();
  await expect(
    page.locator(`#stakeholder-${participant.stakeholderId}`),
  ).toContainText("Pending");
  await entry
    .getByRole("button", {
      name: `Source: ${source.filename} / ${chunk.sectionHeading ?? chunk.chunkId}`,
      exact: true,
    })
    .click();
  await expect(page.getByTestId("source-viewer")).toBeVisible();
  await expect(page.getByTestId("source-viewer")).toContainText(
    chunk.text.slice(0, 100),
  );
  expect(writes).toEqual([]);
  expect(project).toEqual(before);
});

for (const hasDocument of [false, true]) {
  test(`failed run preserves ${hasDocument ? "the existing draft" : "the intake"} in its actual phase`, async ({
    page,
  }) => {
    const project = hasDocument
      ? createDemoProject()
      : createDemoStarterProject();
    project.workflowRuns.at(-1)!.state = "FAILED";
    await readOnlyProject(page, () => project);
    await page.goto("/?project=demo&view=dashboard");
    const phases = page.getByTestId("persisted-workflow-progress");
    await expect(phases).toContainText(
      "The operation stopped. Your saved work is preserved.",
    );
    await expect(
      page.getByTestId("persisted-workflow-progress"),
    ).toHaveAttribute(
      "data-current-stage",
      hasDocument ? "quality" : "discovery",
    );
    await expect(
      page.getByTestId(
        `workspace-stage-${hasDocument ? "quality" : "discovery"}`,
      ),
    ).toHaveAttribute("data-status", "blocked");
    await page.getByTestId("interface-language").selectOption("es");
    await expect(phases).toContainText(
      "La operación se detuvo. Tu trabajo guardado se conserva.",
    );
  });
}

test("new-version action returns to ideation and the phase layouts remain usable at desktop and mobile widths", async ({
  page,
}) => {
  let project = createDemoProject();
  const before = structuredClone(project);
  const actions: string[] = [];
  await readOnlyProject(page, () => project);
  await page.route(/\/api\/projects\/[^/]+\/actions$/, (route) => {
    const input = route.request().postDataJSON();
    actions.push(input.action);
    expect(input.action).toBe("START_NEW_VERSION");
    project = startNewVersion(project, input.payload);
    return route.fulfill({
      json: {
        data: {
          ...project,
          workspace: projectWorkspace(project),
          currentExportApproval: evaluateCanonicalExportApproval(project),
        },
      },
    });
  });
  await page.goto("/?project=demo&view=prd-workspace");
  await page.getByTestId("start-new-version").click();
  const dialog = page.getByTestId("start-version-dialog");
  await dialog
    .getByRole("textbox")
    .first()
    .fill("Confirm changed segments, product rules and source ownership.");
  await dialog
    .getByRole("button", { name: "Start new version", exact: true })
    .click();
  await expect(page.getByTestId("sources-screen")).toBeVisible();
  const phases = page.getByTestId("persisted-workflow-progress");
  await expect(phases).toHaveAttribute("data-current-stage", "discovery");
  await expect(phases.getByRole("progressbar")).toHaveAttribute("value", "0");
  expect(actions).toEqual(["START_NEW_VERSION"]);
  expect(project.prd).toBeNull();
  expect(project.prdVersions).toEqual(before.prdVersions);
  expect(project.intakeArchives.at(-1)?.metadata).toEqual(before.metadata);
  await mkdir(".runtime/experience-review", { recursive: true });
  for (const language of ["en", "es"] as const) {
    await page.getByTestId("interface-language").selectOption(language);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 950 });
      // Navigate at the target width: a resize snapshot can catch the mobile
      // sidebar halfway through its closing transition.
      await page.reload();
      await expect(phases).toBeVisible();
      await expect(page.getByTestId("interface-language")).toHaveValue(
        language,
      );
      if (width < 820) {
        await expect
          .poll(() =>
            page
              .getByTestId("sidebar")
              .evaluate((element) => element.getBoundingClientRect().right),
          )
          .toBeLessThanOrEqual(0);
        await expect(page.locator("#workspace-main")).toBeVisible();
      }
      expect(
        await phases.evaluate(
          (element) => element.scrollWidth <= element.clientWidth + 1,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `.runtime/experience-review/phases-${language}-${width}.png`,
        fullPage: false,
        animations: "disabled",
      });
    }
  }
});

test("completed stages reach 100 percent only after explicitly preparing the approved exports", async ({
  page,
}) => {
  let project = runDemoAction(readyProject(), "generate-prd");
  project = runDemoAction(project, "run-validation");
  project = runDemoAction(project, "run-review");
  if (project.workflowRuns.at(-1)?.state === "REVISION_REQUIRED")
    project = runDemoAction(project, "revise-prd");
  project.reviewFindings.forEach((finding) => {
    finding.status = "Overridden";
  });
  project = runDemoAction(project, "approve-prd", {
    actorId: "progress-reviewer",
    actorDisplayName: "Progress reviewer",
  });
  const actions: string[] = [];
  await readOnlyProject(page, () => project);
  await page.route(/\/api\/projects\/[^/]+\/actions$/, (route) => {
    const input = route.request().postDataJSON();
    actions.push(input.action);
    expect(input.action).toBe("EXPORT");
    project = runDemoAction(project, "export");
    return route.fulfill({
      json: {
        data: {
          ...project,
          workspace: projectWorkspace(project),
          currentExportApproval: evaluateCanonicalExportApproval(project),
        },
      },
    });
  });
  await page.goto("/?project=demo&view=dashboard");
  const progress = page.getByTestId("persisted-workflow-progress");
  await expect(progress.getByRole("progressbar")).toHaveAttribute("value", "4");
  await expect(page.getByTestId("workflow-next-step")).toHaveText(
    "Next step: Prepare approved export files",
  );
  await page.getByTestId("nav-exports").click();
  await expect(progress.getByRole("progressbar")).toHaveAttribute("value", "4");
  expect(actions).toEqual([]);
  await page.getByTestId("workflow-next-step").click();
  await expect(progress.getByRole("progressbar")).toHaveAttribute("value", "5");
  await expect(progress).toContainText("100%");
  expect(actions).toEqual(["EXPORT"]);
  await page.getByTestId("nav-dashboard").click();
  await expect(progress.getByRole("progressbar")).toHaveAttribute("value", "5");
  await page.reload();
  await expect(progress.getByRole("progressbar")).toHaveAttribute("value", "5");
  expect(actions).toEqual(["EXPORT"]);
});
