import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { composeAnalysisDocument } from "@/lib/exports/analysis-document";
import type { CanonicalProject } from "@/lib/schemas";

for (const language of ["en", "es"] as const) {
  test(`analysis preview in ${language} shows canonical content without permitting unapproved exports`, async ({
    page,
    request,
  }) => {
    const response = await request.post("/api/projects/examples/brd", {
      data: { language },
    });
    expect(response.status()).toBe(201);
    const project = (await response.json()).data as CanonicalProject;
    const projectId = project.metadata.projectId;
    const analysis = composeAnalysisDocument(project);
    try {
      await page.goto(`/?project=${projectId}&view=exports`);
      await page.getByTestId("interface-language").selectOption(language);
      const preview = page.getByTestId("analysis-preview");
      await expect(preview).toBeVisible();
      const article = preview.locator("article");
      await expect(article).toHaveAttribute("lang", language);
      const writes: string[] = [];
      page.on("request", (entry) => {
        if (!["GET", "HEAD"].includes(entry.method())) writes.push(entry.url());
      });
      const headings = analysis.blocks.filter(
        (block) => block.kind === "heading",
      );
      for (const heading of headings) {
        const nav = preview
          .getByRole("navigation")
          .getByRole("button", { name: heading.text, exact: true });
        await nav.click();
        await expect(nav).toHaveAttribute("aria-current", "true");
        await expect(
          article.getByRole("heading", { name: heading.text, exact: true }),
        ).toBeVisible();
        await expect
          .poll(() => article.evaluate((element) => element.scrollTop))
          .toBe(0);
        await article.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        });
      }
      const useCases = headings.find((heading) =>
        /Actors and functional|Actores y casos/i.test(heading.text),
      )!;
      await preview
        .getByRole("button", { name: useCases.text, exact: true })
        .click();
      await expect(article.getByRole("table")).toHaveCount(
        project.prd!.userJourneys.length,
      );
      await mkdir(".runtime/analysis-preview-ui", { recursive: true });
      await page.setViewportSize({ width: 1440, height: 1000 });
      await preview.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `.runtime/analysis-preview-ui/${language}-1440.png`,
      });
      const download =
        language === "es"
          ? "Descargar Documento de Análisis"
          : "Download Analysis Document";
      await expect(
        page.getByRole("button", { name: `${download} DOCX`, exact: true }),
      ).toBeDisabled();
      await expect(
        page.getByRole("button", { name: `${download} PDF`, exact: true }),
      ).toBeDisabled();
      expect(
        (
          await request.get(`/api/projects/${projectId}/exports/analysis-pdf`)
        ).status(),
      ).toBe(403);
      await page
        .getByTestId("interface-language")
        .selectOption(language === "es" ? "en" : "es");
      await expect(article).toHaveAttribute("lang", language);
      const a11y = await new AxeBuilder({ page })
        .include(".analysis-preview")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(a11y.violations).toEqual([]);
      await page.setViewportSize({ width: 390, height: 950 });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      await page.screenshot({
        path: `.runtime/analysis-preview-ui/${language}-390.png`,
      });
      expect(writes).toEqual([]);
      const after = (
        await (await request.get(`/api/projects/${projectId}`)).json()
      ).data;
      expect(after).toEqual(project);
    } finally {
      expect((await request.delete(`/api/projects/${projectId}`)).ok()).toBe(
        true,
      );
    }
  });
}
