import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import { projectWorkspace } from "@/lib/ux/workspace";

test("SDLC sidebar navigation and locale survive reload without advancing the project", async ({
  page,
}) => {
  const project = createDemoStarterProject();
  const workspace = projectWorkspace(project);
  await page.route(/\/api\/projects\/[^/]+$/, (route) =>
    route.fulfill({ json: { data: { ...project, workspace } } }),
  );
  const writes: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD"].includes(request.method())) writes.push(request.url());
  });
  await page.goto("/?project=demo&view=dashboard");
  await expect(page.getByTestId("persisted-workflow-progress")).toHaveAttribute(
    "data-current-stage",
    workspace.currentStage,
  );
  await page.getByTestId("nav-sdlc").click();
  await expect(page).toHaveURL(/view=sdlc/);
  await expect(page.getByTestId("sdlc-process-map")).toBeVisible();
  await expect(page.getByTestId("nav-sdlc")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByTestId("persisted-workflow-progress")).toHaveCount(0);
  await expect(page.getByTestId("experience-phases")).toHaveCount(0);
  await expect(page.getByTestId("workflow-next-step-bar")).toHaveCount(0);
  await page.getByTestId("sdlc-stage-test").click();
  await expect(page.getByTestId("sdlc-stage-test")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByTestId("sdlc-stage-detail")).toBeVisible();

  for (const locale of ["es", "en"] as const) {
    await page.getByTestId("interface-language").selectOption(locale);
    await expect(page.getByTestId("nav-sdlc")).toHaveText(
      locale === "es" ? "Proceso SDLC" : "SDLC process",
    );
    await page.reload();
    await expect(page.getByTestId("sdlc-process-map")).toBeVisible();
    await expect(page.getByTestId("interface-language")).toHaveValue(locale);
    await expect(page.getByTestId("nav-sdlc")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByTestId("nav-sdlc")).toHaveText(
      locale === "es" ? "Proceso SDLC" : "SDLC process",
    );
  }

  await page.getByTestId("nav-readiness").click();
  await expect(page.getByTestId("persisted-workflow-progress")).toHaveAttribute(
    "data-current-stage",
    workspace.currentStage,
  );
  await page.getByTestId("nav-sdlc").click();
  await page.getByTestId("sdlc-action-exports").click();
  await expect(page).toHaveURL(/view=exports/);
  await expect(page.getByTestId("export-approval-lock")).toBeVisible();
  expect(writes).toEqual([]);
});

test("the SDLC process is available even when no project can be loaded", async ({
  page,
}) => {
  await page.route(/\/api\/projects\/[^/]+$/, (route) =>
    route.fulfill({
      status: 404,
      json: { error: { message: "Project not found." } },
    }),
  );
  await page.goto("/?project=not-a-project&view=sdlc");
  await expect(page.getByTestId("sdlc-process-map")).toBeVisible();
  await expect(page.getByTestId("nav-sdlc")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByTestId("workflow-next-step-bar")).toHaveCount(0);
  await page.getByTestId("interface-language").selectOption("es");
  await expect(page.getByTestId("nav-sdlc")).toHaveText("Proceso SDLC");
});

test("SDLC interview context is attributed and has no misleading action in both languages and viewport sizes", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const project = createDemoStarterProject();
  await page.route(/\/api\/projects\/[^/]+$/, (route) =>
    route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    }),
  );
  await page.goto("/?project=demo&view=sdlc");
  const map = page.getByTestId("sdlc-process-map");
  const context = page.getByTestId("sdlc-interview-context");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const locale of ["en", "es"] as const) {
      await page.getByTestId("interface-language").selectOption(locale);
      await expect(map.getByRole("heading", { level: 1 })).toHaveText(
        locale === "es"
          ? "Dónde encajan las PoC en el SDLC"
          : "Where the PoCs fit in the SDLC",
      );
      await expect(map.getByRole("tablist")).toHaveAccessibleName(
        locale === "es" ? "Etapas del SDLC" : "SDLC stages",
      );
      await page.getByTestId("sdlc-stage-operations").click();
      await expect(page.getByTestId("sdlc-stage-operations")).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await context.scrollIntoViewIfNeeded();
      await expect(context.getByRole("heading")).toHaveText(
        locale === "es"
          ? "Sala de diseño: contexto de la entrevista"
          : "Sala de diseño: interview context",
      );
      await expect(context).toContainText("00:55:07–00:59:34");
      await expect(context.getByRole("button")).toHaveCount(0);
      await expect(context.getByRole("link")).toHaveCount(0);
      await expect(page.getByTestId("sdlc-explore-handoff")).toHaveCount(0);
      await expect(page.getByTestId("sdlc-stage-operations")).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await page.getByTestId("sdlc-stage-operations").focus();
      await page.keyboard.press("Home");
      await page.keyboard.press("ArrowRight");
      await expect(page.getByTestId("sdlc-stage-analysis")).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.getByTestId("sdlc-stage-analysis")).toBeFocused();
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        )
        .toBe(true);
      const contentBounds = await page.locator("#workspace-main").boundingBox();
      const mapBounds = await map.boundingBox();
      expect(contentBounds).not.toBeNull();
      expect(mapBounds).not.toBeNull();
      expect(mapBounds!.x - contentBounds!.x).toBeGreaterThanOrEqual(12);
      if (width === 1440) {
        const accessibility = await new AxeBuilder({ page })
          .include(".sdlc-map")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        expect(accessibility.violations).toEqual([]);
      }
    }
  }
  expect(pageErrors).toEqual([]);
});
