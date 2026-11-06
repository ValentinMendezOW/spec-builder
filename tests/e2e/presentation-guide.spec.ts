import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Requirement } from "@/lib/schemas";

for (const language of ["en", "es"] as const) {
  test(`presentation in ${language} uses an isolated example and returns to the complete editable workspace`, async ({
    page,
  }) => {
    await page.addInitScript(
      (locale) =>
        localStorage.setItem("specbuilder-interface-language", locale),
      language,
    );
    await page.goto("/?view=dashboard");
    await expect(page.getByTestId("presentation-guide")).toHaveCount(0);
    await page.getByTestId("presentation-toggle").click();
    await expect(page.getByTestId("presentation-guide")).toBeVisible();
    const original = (
      await (await page.request.get("/api/projects/demo")).json()
    ).data;
    await page.getByTestId("presentation-example").click();
    await expect(page).toHaveURL(
      /project=project-example-brd-[^&]+&view=dashboard&presentation=1/,
    );
    const projectId = new URL(page.url()).searchParams.get("project")!;
    const prepared = (
      await (await page.request.get(`/api/projects/${projectId}`)).json()
    ).data;
    expect(prepared.metadata.demoMode).toBe(true);
    expect(prepared.prd.language).toBe(
      language === "es" ? "Spanish" : "English",
    );
    expect(prepared.approvals).toEqual([]);
    expect(prepared.modelUsage).toEqual([]);
    const writes: string[] = [];
    page.on("request", (request) => {
      if (!["GET", "HEAD"].includes(request.method()))
        writes.push(request.url());
    });
    for (let step = 0; step < 6; step += 1) {
      await page.getByTestId(`presentation-stop-${step}`).click();
      await expect(
        page.getByTestId(`presentation-stop-${step}`),
      ).toHaveAttribute("aria-current", "step");
    }
    await expect(page.getByTestId("export-approval-lock")).toBeVisible();
    await page.getByTestId("nav-sources").click();
    await expect(page.getByTestId("presentation-stop-1")).toHaveAttribute(
      "aria-current",
      "step",
    );
    await page.getByTestId("presentation-stop-5").click();
    await expect(
      page.getByRole("link", { name: /^Download |^Descargar / }),
    ).toHaveCount(0);
    await page.getByTestId("presentation-stop-3").click();
    await page.reload();
    await expect(page.getByTestId("presentation-stop-3")).toHaveAttribute(
      "aria-current",
      "step",
    );
    await expect(page.getByTestId("actual-prd-document")).toBeVisible();
    await expect(page.locator(".prd-sections nav button")).toHaveCount(22);
    await expect(page.locator(".section-quality")).toHaveCount(22);
    await expect(
      page
        .getByRole("region", {
          name:
            language === "es"
              ? "Documento BRD completo"
              : "Complete BRD document",
          exact: true,
        })
        .locator(":scope > .prd-editor__head"),
    ).toContainText(language === "es" ? "/ Borrador /" : "/ Draft /");
    // The prepared operations requirement now has its two literal sources;
    // only the lifecycle and channel decisions remain unresolved.
    const requirements = prepared.prd.requirements as Requirement[];
    expect(
      requirements
        .filter((requirement) => requirement.status === "Unresolved")
        .map((requirement) => requirement.requirementId),
    ).toEqual(["REQ-DAT-002", "REQ-FUN-003"]);
    const operations = requirements.find(
      (requirement) => requirement.requirementId === "REQ-FUN-004",
    )!;
    expect(operations.status).toBe("Proposed");
    expect(operations.inference).toBe(false);
    expect(operations.sourceReferences).toHaveLength(2);
    await expect(page.getByTestId("review-draft-conflicts")).toHaveText(
      language === "es"
        ? "Revisar 2 conflictos pendientes"
        : "Review 2 unresolved conflicts",
    );
    const opposite = language === "es" ? "en" : "es";
    await page.getByTestId("interface-language").selectOption(opposite);
    await expect(page.getByTestId("presentation-guide")).toContainText(
      opposite === "es" ? "El BRD editable" : "The editable BRD",
    );
    await page.getByTestId("interface-language").selectOption(language);
    expect(writes).toEqual([]);
    expect(
      (await (await page.request.get(`/api/projects/${projectId}`)).json())
        .data,
    ).toEqual(prepared);
    expect(
      (await (await page.request.get("/api/projects/demo")).json()).data,
    ).toEqual(original);

    const a11y = await new AxeBuilder({ page })
      .include(".presentation-guide")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(a11y.violations).toEqual([]);
    await page.setViewportSize({ width: 390, height: 950 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    await mkdir(".runtime/presentation-review", { recursive: true });
    await page.screenshot({
      path: `.runtime/presentation-review/spec-${language}-390.png`,
      animations: "disabled",
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({
      path: `.runtime/presentation-review/spec-${language}-1440.png`,
      animations: "disabled",
    });

    // Full-workspace mode preserves the same document and all original editing controls.
    await page.getByTestId("presentation-toggle").click();
    await expect(page.getByTestId("presentation-guide")).toHaveCount(0);
    await expect(page.getByTestId("persisted-workflow-progress")).toBeVisible();
    await expect(page).toHaveURL(
      new RegExp(`project=${projectId}&view=prd-workspace$`),
    );
    const section = prepared.prd.sections[0];
    await page.getByTestId(`edit-section-${section.sectionId}`).click();
    const editor = page.locator(".prd-section-editor");
    const text = `${section.content}\nPresentation handover retained in this example.`;
    await editor.getByRole("textbox").fill(text);
    await editor
      .getByRole("button", {
        name: language === "es" ? "Guardar sección" : "Save section",
        exact: true,
      })
      .click();
    await expect(editor).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("presentation-guide")).toHaveCount(0);
    await expect(page.getByTestId("actual-prd-document")).toContainText(
      "Presentation handover retained in this example.",
    );
    const saved = (
      await (await page.request.get(`/api/projects/${projectId}`)).json()
    ).data;
    expect(saved.modelUsage).toEqual([]);
    expect(saved.approvals).toEqual([]);
  });
}
