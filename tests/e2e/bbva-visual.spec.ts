import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createDemoProject } from "@/fixtures/demo-project";
import { projectWorkspace } from "@/lib/ux/workspace";

async function visualFixture(page: Page, critical = false) {
  const project = createDemoProject();
  if (critical) project.reviewFindings[0]!.severity = "Critical";
  const before = JSON.stringify(project);
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      // The critical style fixture exercises the canonical-only compatibility view.
      json: {
        data: critical
          ? project
          : { ...project, workspace: projectWorkspace(project) },
      },
    }),
  );
  return () => expect(JSON.stringify(project)).toBe(before);
}
for (const width of [1440, 1280]) {
  test(`BBVA Spec Builder shell keeps exact brand, palette and aligned controls at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const unchanged = await visualFixture(page);
    await page.goto("/?project=demo&view=dashboard");
    await expect(page.getByTestId("dashboard-screen")).toBeVisible();
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      "rgb(247, 248, 248)",
    );
    await expect(page.locator(".topbar")).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await expect(page.getByTestId("sidebar")).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await expect(page.getByTestId("nav-dashboard")).toHaveCSS(
      "border-left-color",
      "rgb(0, 19, 145)",
    );
    await expect(page.getByTestId("nav-dashboard")).toHaveCSS(
      "border-left-width",
      "3px",
    );
    const logo = page.locator(".topbar .bbva-logo");
    await expect(logo).toHaveAttribute("src", "/bbva-wordmark.png");
    const asset = await page.request.get("/bbva-wordmark.png");
    expect(asset.ok()).toBe(true);
    expect(
      createHash("sha256")
        .update(await asset.body())
        .digest("hex"),
    ).toBe("1f5c31b72ee12de27c95f4618b9104b30e5f4a405698b34487aba9d93e5b48d8");
    const logoBounds = await logo.boundingBox();
    expect(logoBounds).not.toBeNull();
    expect(
      Math.abs(logoBounds!.width / logoBounds!.height - 3840 / 1151),
    ).toBeLessThan(0.01);
    await expect(logo).toHaveCSS("height", "26px");
    await expect(logo).toHaveCSS("filter", "none");
    await expect(logo).toHaveCSS("opacity", "1");
    await expect(page.getByTestId("bbva-header-brand")).toContainText(
      "Spec Builder",
    );
    const brandGap = await page
      .getByTestId("bbva-header-brand")
      .evaluate((element) => getComputedStyle(element).columnGap);
    expect(brandGap).toBe("26px");
    const language = page.getByTestId("interface-language");
    const actor = page.getByTestId("persona-selector");
    const menu = page.getByTestId("demo-access-menu");
    await expect(actor).toHaveText("App Owner");
    await expect(actor).not.toContainText("simple");
    const boxes = await Promise.all(
      [language, actor, menu].map((control) => control.boundingBox()),
    );
    for (const box of boxes) expect(box).not.toBeNull();
    const centers = boxes.map((box) => box!.y + box!.height / 2);
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1);
    expect(boxes[0]!.x + boxes[0]!.width).toBeLessThanOrEqual(boxes[1]!.x);
    expect(boxes[1]!.x + boxes[1]!.width).toBeLessThanOrEqual(boxes[2]!.x);
    await expect(language.locator("..").locator(".sr-only")).toHaveCSS(
      "position",
      "absolute",
    );
    await expect(language.locator("..").locator(".sr-only")).toHaveCSS(
      "width",
      "1px",
    );
    const nextAction = page.getByTestId("workflow-next-step");
    await expect(nextAction).toHaveCSS("background-color", "rgb(0, 19, 145)");
    await expect(nextAction).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(nextAction).toHaveCSS("border-radius", "8px");
    const workflow = page.getByTestId("persisted-workflow-progress");
    await expect(workflow.locator(".button--primary")).toHaveCount(1);
    await expect(workflow.getByRole("progressbar")).toHaveAttribute("max", "5");
    await expect(workflow.getByRole("progressbar")).toHaveAttribute(
      "value",
      "2",
    );
    await expect(page.getByTestId("create-prd")).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await expect(page.getByTestId("create-prd")).toHaveCSS(
      "color",
      "rgb(0, 19, 145)",
    );
    await expect(page.getByTestId("create-prd")).toHaveCSS(
      "border-radius",
      "8px",
    );
    await expect(page.locator(".project-hero")).toHaveCSS(
      "border-radius",
      "16px",
    );
    await expect(page.locator(".agent-team")).toHaveCSS("border-radius", "0px");
    await expect(page.locator(".workflow-progress-summary")).toHaveCSS(
      "border-radius",
      "0px",
    );
    await expect(page.getByTestId("page-title")).toHaveCSS(
      "font-family",
      /Tiempos Headline/,
    );
    await expect(page.getByTestId("page-title")).toHaveCSS(
      "font-weight",
      "700",
    );
    await expect(page.locator(".agent-team h2")).toHaveCSS(
      "font-family",
      /Benton Sans BBVA/,
    );
    for (const chip of await page
      .locator(".dashboard-screen .status-chip")
      .all()) {
      await expect(chip.locator("svg")).toHaveCount(1);
      expect((await chip.textContent())?.trim()).not.toBe("");
    }
    const result = await new AxeBuilder({ page })
      .include(
        ".topbar, .sidebar, .workflow-progress-summary, .dashboard-screen",
      )
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(result.violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width === 1440) {
      await mkdir("output/playwright/bbva-preview", { recursive: true });
      await page.screenshot({
        path: "output/playwright/bbva-preview/spec-dashboard.png",
        fullPage: true,
      });
      await language.selectOption("es");
      await page.screenshot({
        path: "output/playwright/bbva-preview/spec-dashboard-es.png",
        fullPage: false,
      });
    }
    await page.getByTestId("nav-readiness").click();
    await expect(page.getByTestId("readiness-screen")).toBeVisible();
    if (width === 1440)
      await page.screenshot({
        path: "output/playwright/bbva-preview/spec-readiness.png",
        fullPage: true,
      });
    unchanged();
  });
}

test("BBVA Spec Builder review surfaces retain critical borders, square tables and mobile navigation", async ({
  page,
}) => {
  const unchanged = await visualFixture(page, true);
  await page.goto("/?project=demo&view=quality-review");
  await expect(page.getByTestId("quality-review-screen")).toBeVisible();
  const critical = page.locator(".finding-card--critical").first();
  await expect(critical).toHaveCSS("border-left-color", "rgb(195, 10, 10)");
  await expect(critical).toHaveCSS("border-left-width", "4px");
  await expect(
    critical.locator(".status-chip--danger").first().locator("svg"),
  ).toHaveCount(1);
  await page.getByTestId("nav-sources").click();
  await expect(page.getByTestId("page-title")).toHaveText("Source library");
  for (const table of await page.locator("table").all())
    await expect(table).toHaveCSS("border-radius", "0px");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".topbar .bbva-logo")).toHaveCSS("height", "26px");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page.getByTestId("nav-dashboard").click();
  await expect(page.getByTestId("dashboard-screen")).toBeVisible();
  const mobileOverflow = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".dashboard-screen *")]
      .filter(
        (element) => element.getBoundingClientRect().right > innerWidth + 1,
      )
      .map((element) => ({
        tag: element.tagName,
        className: element.className,
        width: element.getBoundingClientRect().width,
      })),
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    JSON.stringify(mobileOverflow),
  ).toBe(true);
  unchanged();
});
