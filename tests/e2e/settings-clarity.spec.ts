import { expect, test, type Page } from "@playwright/test";
import { createDemoProject } from "@/fixtures/demo-project";
import { createPreparedBrdExample } from "@/lib/workflow/prepared-brd-example";

/** Simulate the live server's public capabilities; creation uses the real API. */
async function showLiveProject(page: Page) {
  const original = (await (await page.request.get("/api/projects/demo")).json())
    .data;
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: {
        data: {
          ...original,
          mode: "Live-model mode",
          metadata: { ...original.metadata, demoMode: false },
          runtime: {
            demoShortcutsEnabled: false,
            liveModelMissingKey: false,
          },
        },
      },
    }),
  );
  return original;
}

for (const locale of ["en", "es"] as const) {
  test(`a live project activates an isolated demo with ${locale === "en" ? "mouse" : "keyboard"} in ${locale}`, async ({
    page,
  }) => {
    const original = await showLiveProject(page);
    await page.goto("/?project=demo&view=settings");
    await page.getByTestId("interface-language").selectOption(locale);
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST") requests.push(request.url());
    });
    const activate = page.getByTestId("activate-demo-mode");
    await expect(activate).toHaveText(
      locale === "es" ? "Activar modo demostración" : "Activate demo mode",
    );
    if (locale === "es") {
      await activate.focus();
      await page.keyboard.press("Enter");
    } else await activate.click();
    await expect(page).toHaveURL(
      /project=project-example-brd-[^&]+&view=dashboard&presentation=1/,
    );
    await expect(page.getByTestId("presentation-guide")).toBeVisible();
    const projectId = new URL(page.url()).searchParams.get("project")!;
    const prepared = (
      await (await page.request.get(`/api/projects/${projectId}`)).json()
    ).data;
    expect(projectId).not.toBe(original.metadata.projectId);
    expect(prepared.metadata.demoMode).toBe(true);
    expect(prepared.prd.language).toBe(locale === "es" ? "Spanish" : "English");
    expect(prepared.approvals).toEqual([]);
    expect(prepared.prd.approval).toBeNull();
    expect(prepared.modelUsage).toEqual([]);
    expect(
      prepared.auditEvents.some(
        (event: { actorId: string; correlationId: string }) =>
          event.actorId === "prepared-brd-example" && event.correlationId,
      ),
    ).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatch(/\/api\/projects\/examples\/brd$/);
    await page.getByTestId("nav-settings").click();
    await page.reload();
    const settings = page.getByTestId("settings-screen");
    await expect(settings.locator(".choice-card--selected")).toContainText(
      locale === "es" ? "Modo demostración" : "Demo mode",
    );
    await expect(page.getByTestId("activate-demo-mode")).toHaveCount(0);
    await expect(page.getByTestId("presentation-guide")).toBeVisible();
    expect(
      (await (await page.request.get("/api/projects/demo")).json()).data,
    ).toEqual(original);
    expect(
      (await (await page.request.get(`/api/projects/${projectId}`)).json())
        .data,
    ).toEqual(prepared);
    const download = await page.request.get(
      `/api/projects/${projectId}/exports/analysis-docx`,
    );
    expect(download.status()).toBe(403);
  });

  test(`demo activation in ${locale} prevents repeated requests and recovers visibly from failure`, async ({
    page,
  }) => {
    const original = await showLiveProject(page);
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    let requests = 0;
    await page.route("**/api/projects/examples/brd", async (route) => {
      requests += 1;
      if (requests === 1) {
        await barrier;
        await route.fulfill({
          status: 503,
          json: { error: { message: "The example BRD could not be opened." } },
        });
      } else await route.continue();
    });
    await page.goto("/?project=demo&view=settings");
    await page.getByTestId("interface-language").selectOption(locale);
    const activate = page.getByTestId("activate-demo-mode");
    await activate.click();
    await expect(activate).toBeDisabled();
    await expect(activate).toHaveText(
      locale === "es" ? "Abriendo demostración…" : "Opening demo…",
    );
    await expect.poll(() => requests).toBe(1);
    const bounds = await activate.boundingBox();
    expect(bounds).not.toBeNull();
    await page.mouse.click(
      bounds!.x + bounds!.width / 2,
      bounds!.y + bounds!.height / 2,
    );
    expect(requests).toBe(1);
    release();
    await expect(activate).toBeEnabled();
    await expect(
      page.getByText(
        locale === "es"
          ? "No se pudo abrir el BRD de ejemplo."
          : "The example BRD could not be opened.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page).toHaveURL(/project=demo&view=settings$/);
    expect(
      (await (await page.request.get("/api/projects/demo")).json()).data,
    ).toEqual(original);
    await activate.click();
    await expect(page).toHaveURL(
      /project=project-example-brd-[^&]+&view=dashboard&presentation=1/,
    );
    expect(requests).toBe(2);
    await expect(page.getByTestId("presentation-guide")).toBeVisible();
  });
}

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
