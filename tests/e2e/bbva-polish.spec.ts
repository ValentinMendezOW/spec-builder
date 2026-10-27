import { mkdir } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createDemoProject } from "@/fixtures/demo-project";
import { projectWorkspace } from "@/lib/ux/workspace";

async function fixture(page: Page) {
  const project = createDemoProject();
  // A saved content separator is intentionally retained; only authored UI changes.
  project.metadata.name = "Saved initiative · Original wording";
  const original = structuredClone(project);
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    }),
  );
  return () => expect(project).toEqual(original);
}

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  expect(bounds).not.toBeNull();
  return bounds!;
}

for (const width of [1440, 1280]) {
  test(`Spec Builder content grid and compact controls align across views at ${width}px`, async ({
    page,
  }) => {
    const duplicateKeyWarnings: string[] = [];
    page.on("console", (message) => {
      if (/same key|unique.*key.*prop/i.test(message.text()))
        duplicateKeyWarnings.push(message.text());
    });
    await page.setViewportSize({ width, height: 1000 });
    const unchanged = await fixture(page);
    await page.goto("/?project=demo&view=dashboard");
    await expect(page.getByTestId("dashboard-screen")).toBeVisible();
    const language = page.getByTestId("interface-language");
    const languageFrame = language.locator("..");
    await expect(language).toHaveCSS("appearance", "none");
    await expect(language).toHaveCSS("padding-left", "0px");
    await expect(language).toHaveCSS("font-size", "12px");
    await expect(languageFrame).toHaveCSS("padding-left", "12px");
    await expect(languageFrame).toHaveCSS("border-width", "1px");
    await expect(languageFrame).toHaveCSS("height", "38px");
    const controls = await Promise.all(
      [
        languageFrame,
        page.getByTestId("persona-selector"),
        page.getByTestId("demo-access-menu"),
      ].map(box),
    );
    expect(controls.map((bounds) => bounds.height)).toEqual([38, 38, 38]);
    const centers = controls.map((bounds) => bounds.y + bounds.height / 2);
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1);
    await expect(page.getByTestId("persona-selector")).toContainText(
      "simple / Business Analyst",
    );
    if (width === 1440) {
      await mkdir("output/playwright/bbva-polish", { recursive: true });
      await page.locator(".topbar").screenshot({
        path: "output/playwright/bbva-polish/spec-header-en.png",
      });
    }

    for (const locale of ["en", "es"]) {
      await language.selectOption(locale);
      if (locale === "es" && width === 1440)
        await page.locator(".topbar").screenshot({
          path: "output/playwright/bbva-polish/spec-header-es.png",
        });
      for (const view of [
        "dashboard",
        "sources",
        "traceability",
        "readiness",
        "prd-workspace",
        "quality-review",
        "exports",
        "run-history",
        "settings",
      ]) {
        await page.getByTestId(`nav-${view}`).click();
        const screen = page.getByTestId(
          view === "traceability" ? "sources-traceability" : `${view}-screen`,
        );
        await expect(screen).toBeVisible();
        const screenBox = await box(screen);
        const summary = await box(
          page.getByTestId("persisted-workflow-progress"),
        );
        const padding = await screen.evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).paddingLeft),
        );
        expect(Math.abs(summary.x - screenBox.x - padding), view).toBeLessThan(
          1,
        );
        expect(
          Math.abs(
            summary.x +
              summary.width -
              (screenBox.x + screenBox.width - padding),
          ),
          view,
        ).toBeLessThan(1);
        for (const chrome of await page
          .locator(
            ".topbar, .sidebar, .screen-header, .workflow-progress-summary__counts",
          )
          .all()) {
          expect(
            await chrome.innerText(),
            `${locale}/${view} interface copy`,
          ).not.toContain("·");
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `${locale}/${view} horizontal overflow`,
        ).toBe(true);
        if (
          locale === "es" &&
          width === 1440 &&
          ["dashboard", "sources", "quality-review"].includes(view)
        ) {
          await mkdir("output/playwright/bbva-polish", { recursive: true });
          await page.screenshot({
            path: `output/playwright/bbva-polish/spec-${view}-es.png`,
            fullPage: true,
          });
        }
      }
    }

    await page.getByTestId("nav-project-setup").click();
    const setup = page.getByTestId("project-setup-screen");
    await expect(setup).toBeVisible();
    const setupBox = await box(setup);
    const mainBox = await box(page.locator("#workspace-main"));
    const header = await box(page.locator(".guided-onboarding__header"));
    const panel = await box(page.locator(".guided-onboarding__panel"));
    expect(Math.abs(header.x - panel.x)).toBeLessThan(1);
    expect(Math.abs(header.width - panel.width)).toBeLessThan(1);
    expect(Math.abs(setupBox.x - mainBox.x)).toBeLessThan(1);
    expect(Math.abs(setupBox.width - mainBox.width)).toBeLessThan(1);
    expect(Math.abs(header.x - setupBox.x - 24)).toBeLessThan(1);
    const product = await box(page.locator("#onboarding-product"));
    const domain = await box(page.locator("#onboarding-businessDomain"));
    expect(Math.abs(product.y - domain.y)).toBeLessThan(1);
    expect(product.height).toBe(38);
    expect(domain.height).toBe(38);
    expect(Math.abs(product.width - domain.width)).toBeLessThan(1);
    if (width === 1440)
      await page.screenshot({
        path: "output/playwright/bbva-polish/spec-setup-es.png",
        fullPage: true,
      });
    await expect(page.locator(".project-crumb")).toContainText(
      "Saved initiative / Original wording",
    );
    expect(duplicateKeyWarnings).toEqual([]);
    unchanged();
  });
}
