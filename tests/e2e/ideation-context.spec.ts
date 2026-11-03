import { expect, test } from "@playwright/test";

for (const language of ["en", "es"] as const) {
  for (const outputLanguage of ["English", "Spanish"] as const) {
    test(`ideation retains ${outputLanguage} output with ${language} interface and navigable pending context`, async ({
      page,
      request,
    }) => {
      await page.goto("/?view=project-setup");
      const setup = page.getByTestId("project-setup-screen");
      await expect(setup.locator('[name="projectName"]')).toBeEnabled();
      await page.getByTestId("interface-language").selectOption(language);
      await setup.locator(".guided-onboarding__steps button").nth(2).click();
      await setup
        .getByText(
          language === "es"
            ? "Idioma del documento y contexto de sistemas"
            : "Document language and systems context",
          { exact: true },
        )
        .click();
      await setup
        .locator('[name="outputLanguage"]')
        .selectOption(outputLanguage);
      await setup
        .locator('[name="inScope"]')
        .fill("Original scope / R01 / 20% / término literal");
      await setup
        .getByText(
          language === "es"
            ? "¿Hay algo que aún no sabes?"
            : "Something is still unknown?",
          { exact: true },
        )
        .click();
      await setup
        .getByRole("button", {
          name:
            language === "es"
              ? "Marcar pendiente: Reglas y excepciones"
              : "Mark pending: Rules and exceptions",
          exact: true,
        })
        .click();
      await expect(setup.locator('[name="inScope"]')).toHaveValue(
        new RegExp(
          `^Original scope / R01 / 20% / término literal\\n${language === "es" ? "Falta confirmar" : "Business rules"}`,
        ),
      );
      await expect(setup.locator(".guided-onboarding__pending")).toContainText(
        language === "es" ? "decisiones confirmadas" : "confirmed decisions",
      );
      await expect(page.getByTestId("onboarding-save-status")).toContainText(
        language === "es" ? "Configuración guardada" : "Setup saved",
      );
      const initialScope = await setup.locator('[name="inScope"]').inputValue();
      await page.getByTestId("nav-dashboard").click();
      await page.getByTestId("nav-project-setup").click();
      await expect(setup.locator('[name="inScope"]')).toHaveValue(initialScope);
      await page.reload();
      await expect(setup.locator('[name="inScope"]')).toHaveValue(initialScope);
      await setup
        .getByText(
          language === "es"
            ? "Idioma del documento y contexto de sistemas"
            : "Document language and systems context",
          { exact: true },
        )
        .click();
      await expect(setup.locator('[name="outputLanguage"]')).toHaveValue(
        outputLanguage,
      );
      await page
        .getByTestId("interface-language")
        .selectOption(language === "es" ? "en" : "es");
      await expect(setup.locator('[name="outputLanguage"]')).toHaveValue(
        outputLanguage,
      );
      await expect(setup.locator('[name="inScope"]')).toHaveValue(initialScope);
      await page.getByTestId("interface-language").selectOption(language);
      await setup.locator(".guided-onboarding__steps button").nth(5).click();
      await setup
        .getByRole("button", {
          name:
            language === "es"
              ? "Revisar reglas y excepciones"
              : "Review rules and exceptions",
          exact: true,
        })
        .click();
      await expect(setup.locator('[name="inScope"]')).toBeFocused();
      const draftId = await page.evaluate(() =>
        localStorage.getItem("specbuilder.onboarding-draft.v1"),
      );
      const saved = (
        await (await request.get(`/api/onboarding/${draftId}`)).json()
      ).data.draft;
      expect(saved.outputLanguage).toBe(outputLanguage);
      expect(saved.inScope).toBe(initialScope);
      expect(saved).not.toHaveProperty("approvals");
    });
  }
}
