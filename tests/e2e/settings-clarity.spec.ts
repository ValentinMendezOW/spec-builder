import { expect, test } from "@playwright/test";
import { createDemoProject } from "@/fixtures/demo-project";
import { createPreparedBrdExample } from "@/lib/workflow/prepared-brd-example";

for (const locale of ["en", "es"] as const) {
  test(`prepared example explains fixed mode and links to editable settings in ${locale}`, async ({
    page,
  }) => {
    const project = createPreparedBrdExample("en");
    let mutations = 0;
    page.on("request", (request) => {
      if (request.method() === "POST") mutations += 1;
    });
    await page.route(/\/api\/projects\/[^/]+$/, (route) =>
      route.fulfill({ json: { data: project } }),
    );
    await page.goto(`/?project=${project.metadata.projectId}&view=settings`);
    await page.getByTestId("interface-language").selectOption(locale);
    const settings = page.getByTestId("settings-screen");
    await expect(
      settings.getByTestId("prepared-example-mode-notice"),
    ).toContainText(
      locale === "es"
        ? "aunque el servidor opere con IA real"
        : "even when the server runs in live mode",
    );
    await expect(settings.locator('input[name="mode"]')).toHaveCount(0);
    await expect(settings.getByRole("combobox")).toHaveCount(0);
    await expect(settings).toContainText(
      locale === "es"
        ? "solo lectura para todos los roles"
        : "read-only for every role",
    );
    await page.setViewportSize({ width: 640, height: 900 });
    const cards = settings.locator(".choice-card");
    const firstCard = await cards.nth(0).boundingBox();
    const secondCard = await cards.nth(1).boundingBox();
    expect(firstCard).not.toBeNull();
    expect(secondCard).not.toBeNull();
    expect(secondCard!.y).toBeGreaterThan(firstCard!.y + firstCard!.height);
    expect(firstCard!.width).toBeGreaterThan(400);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await settings
      .getByRole("link", {
        name: locale === "es" ? "Roles y permisos" : "Roles and permissions",
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(/#settings-role$/);
    await settings
      .getByRole("link", {
        name: locale === "es" ? "Modelo y modo" : "Model & mode",
        exact: true,
      })
      .click();
    await settings
      .getByRole("button", {
        name:
          locale === "es"
            ? "Configurar un proyecto nuevo"
            : "Configure a new project",
        exact: true,
      })
      .click();
    await expect(page.getByTestId("project-setup-screen")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("project-setup-screen")).toBeVisible();
    await expect(page.getByTestId("interface-language")).toHaveValue(locale);
    expect(mutations).toBe(0);
  });
}

test("live project reports recorded models without presenting historical fixtures as current configuration", async ({
  page,
}) => {
  const project = createDemoProject();
  project.metadata.demoMode = false;
  project.modelUsage = [];
  await page.route(/\/api\/projects\/[^/]+$/, (route) =>
    route.fulfill({ json: { data: project } }),
  );
  await page.goto("/?project=demo&view=settings");
  await page.getByTestId("interface-language").selectOption("en");
  const settings = page.getByTestId("settings-screen");
  await expect(
    settings.getByTestId("prepared-example-mode-notice"),
  ).toHaveCount(0);
  await expect(settings).toContainText("No live model run recorded");
  await expect(settings.locator(".choice-card--selected")).toContainText(
    "Live-model mode",
  );
  await expect(settings.locator(".choice-card--selected")).not.toContainText(
    "Demo mode",
  );
  await expect(settings.getByRole("combobox")).toHaveCount(0);
});
