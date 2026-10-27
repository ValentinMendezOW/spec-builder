import { createHash } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The sample gate intentionally does not protect APIs. Exercise it without the suite's marker.
test.use({ storageState: { cookies: [], origins: [] } });
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function signIn(page: Page, spanish = false) {
  await page
    .getByRole("textbox", {
      name: spanish ? "Usuario" : "Username",
      exact: true,
    })
    .fill("simple");
  await page
    .getByLabel(spanish ? "Contraseña" : "Password", { exact: true })
    .fill("simple");
  await page
    .getByRole("button", {
      name: spanish ? "Entrar al espacio" : "Enter workspace",
      exact: true,
    })
    .click();
  await expect(page.getByTestId("demo-access-screen")).toHaveCount(0);
  await expect(page.getByTestId("nav-dashboard")).toBeVisible();
}

test("dummy access validates locally and preserves canonical decisions, approval gates and acting-role behavior", async ({
  page,
  context,
}) => {
  const beforeResponse = await page.request.get("/api/projects/demo");
  expect(beforeResponse.ok()).toBe(true);
  const before = (await beforeResponse.json()).data;
  const beforeHash = digest(before);
  let writes = 0;
  page.on("request", (request) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes++;
  });
  await page.goto("/");
  await expect(page.getByTestId("demo-access-screen")).toBeVisible();
  await expect(page.getByTestId("nav-dashboard")).toHaveCount(0);
  await expect(page.getByText(/not real authentication/)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page
    .getByRole("textbox", { name: "Username", exact: true })
    .fill("incorrect");
  await page.getByLabel("Password", { exact: true }).fill("incorrect");
  await page
    .getByRole("button", { name: "Enter workspace", exact: true })
    .click();
  await expect(
    page.getByTestId("demo-access-screen").getByRole("alert"),
  ).toBeFocused();
  await expect(
    page.getByTestId("demo-access-screen").getByRole("alert"),
  ).toContainText("Use simple");
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  expect(
    (await context.cookies()).some(
      (cookie) => cookie.name === "bbva-demo-access",
    ),
  ).toBe(false);
  await signIn(page);
  await expect(page.getByTestId("persona-selector")).toContainText(
    "Business Analyst",
  );
  expect(
    (await context.cookies()).find(
      (cookie) => cookie.name === "bbva-demo-access",
    )?.value,
  ).toBe("preview");
  expect(
    (await context.cookies()).every((cookie) => cookie.value !== "simple"),
  ).toBe(true);
  const stored = await page.evaluate(() => [
    ...Object.entries(localStorage),
    ...Object.entries(sessionStorage),
  ]);
  expect(
    stored.some(
      ([key, value]) =>
        /password|credential|demo-user|demo-pass/i.test(key) ||
        value === "simple",
    ),
  ).toBe(false);
  const after = (await (await page.request.get("/api/projects/demo")).json())
    .data;
  expect(digest(after)).toBe(beforeHash);
  await page.reload();
  await expect(page.getByTestId("nav-dashboard")).toBeVisible();
  await expect(page.getByTestId("demo-access-screen")).toHaveCount(0);
  await expect(page.getByTestId("demo-access-menu")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("demo-access-menu").click();
  await expect(page.getByTestId("demo-access-logout")).toBeVisible();
  await page.getByTestId("demo-access-menu").press("Escape");
  await expect(page.getByTestId("demo-access-logout")).toBeHidden();
  await expect(page.getByTestId("demo-access-menu")).toBeFocused();
  await page.getByTestId("demo-access-menu").click();
  await page.getByTestId("nav-dashboard").focus();
  await expect(page.getByTestId("demo-access-logout")).toBeHidden();
  await page.getByTestId("demo-access-menu").click();
  await expect(page.getByTestId("demo-access-logout")).toBeEnabled();
  await page.getByTestId("demo-access-logout").click();
  await expect(page.getByTestId("demo-access-screen")).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Username", exact: true }),
  ).toHaveValue("");
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  expect(
    (await context.cookies()).some(
      (cookie) => cookie.name === "bbva-demo-access",
    ),
  ).toBe(false);
  const loggedOut = (
    await (await page.request.get("/api/projects/demo")).json()
  ).data;
  expect(digest(loggedOut)).toBe(beforeHash);
  expect(writes).toBe(0);
});

test("the demo selector reuses the existing EN/ES preference and keeps Spanish after entry and logout", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("demo-access-screen")).toBeVisible();
  await page.evaluate(() =>
    localStorage.setItem("specbuilder-interface-language", "es"),
  );
  await page.reload();
  const language = page.getByRole("combobox", {
    name: "Idioma de la interfaz",
    exact: true,
  });
  await expect(language).toHaveValue("es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(
    page.getByRole("heading", { name: "Entra a la demostración", exact: true }),
  ).toBeVisible();
  await language.selectOption("en");
  await expect(
    page.getByRole("heading", { name: "Enter the demonstration", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Interface language", exact: true })
    .selectOption("es");
  await signIn(page, true);
  await expect(
    page.getByRole("combobox", { name: "Idioma de la interfaz", exact: true }),
  ).toHaveValue("es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await page.getByTestId("demo-access-menu").click();
  await page.getByTestId("demo-access-logout").click();
  await expect(
    page.getByRole("heading", { name: "Entra a la demostración", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      localStorage.getItem("specbuilder-interface-language"),
    ),
  ).toBe("es");
});
