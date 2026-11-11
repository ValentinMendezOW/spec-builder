import { expect, test } from "@playwright/test";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import { projectWorkspace } from "@/lib/ux/workspace";

test("retired SDLC links fall back to the normal workspace without changing the project", async ({
  page,
}) => {
  const project = createDemoStarterProject();
  const before = structuredClone(project);
  await page.route(/\/api\/projects\/[^/]+$/, (route) =>
    route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    }),
  );
  const writes: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD"].includes(request.method())) writes.push(request.url());
  });
  for (const language of ["en", "es"] as const) {
    await page.goto("/?project=demo&view=sdlc");
    await page.getByTestId("interface-language").selectOption(language);
    await expect(page.getByTestId("nav-sdlc")).toHaveCount(0);
    await expect(page.getByTestId("sdlc-process-map")).toHaveCount(0);
    await expect(page.getByTestId("experience-phases")).toHaveCount(0);
    await expect(page.locator(".workflow-journey")).toHaveCount(0);
    await expect(page.getByTestId("dashboard-screen")).toBeVisible();
    await expect(page.getByTestId("workflow-next-step")).toHaveCount(1);
    await expect(
      page.getByTestId("persisted-workflow-progress").getByRole("progressbar"),
    ).toHaveAttribute("value", "0");
  }
  expect(writes).toEqual([]);
  expect(project).toEqual(before);
});
