import { expect, test } from "@playwright/test";
import { BBVA_ROLES } from "@/lib/bbva-roles";

test("BBVA roles keep their proper names across EN / ES / reload / navigation", async ({
  page,
}) => {
  await page.goto("/?view=project-setup");
  await page.getByTestId("persona-selector").click();
  await page.locator("#local-author-name").fill("Mariana López");
  await page
    .getByRole("menuitemradio", { name: "App Owner", exact: true })
    .click();
  const identityBefore = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("specbuilder.local-identity.v1")!),
  );
  expect(identityBefore.name).toBe("Mariana López");
  expect(identityBefore.role).toBe("App Owner");
  expect(identityBefore.id).toMatch(/^local-/);
  for (const locale of ["en", "es", "en"]) {
    await page.getByTestId("interface-language").selectOption(locale);
    await page.getByTestId("persona-selector").click();
    for (const role of BBVA_ROLES)
      await expect(
        page.getByRole("menuitemradio", { name: role, exact: true }),
      ).toBeVisible();
    await expect(
      page.getByRole("menuitemradio", {
        name: "Business Analyst",
        exact: true,
      }),
    ).toHaveCount(0);
    await page
      .getByRole("menuitemradio", { name: "Scrum Master", exact: true })
      .click();
    await expect(page.getByTestId("persona-selector")).toHaveText(
      "Mariana López / Scrum Master",
    );
  }
  await page.getByTestId("interface-language").selectOption("es");
  await page.reload();
  await expect(page.getByTestId("interface-language")).toHaveValue("es");
  await expect(page.getByTestId("persona-selector")).toHaveText(
    "Mariana López / Scrum Master",
  );
  const identityAfter = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("specbuilder.local-identity.v1")!),
  );
  expect(identityAfter).toEqual({ ...identityBefore, role: "Scrum Master" });
  await page.getByTestId("nav-settings").click();
  for (const role of BBVA_ROLES)
    await expect(
      page
        .getByTestId("settings-screen")
        .getByText(role, { exact: true })
        .first(),
    ).toBeVisible();
  await expect(
    page
      .getByTestId("settings-screen")
      .getByText("Coordina participantes y dependencias")
      .first(),
  ).toBeVisible();
});
