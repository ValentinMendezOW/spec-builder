import { expect, test } from "@playwright/test";

test("View BRD opens a complete bilingual example from an empty project without changing it", async ({
  page,
}) => {
  const response = await page.request.post("/api/projects", {
    data: {
      name: "Preview preserves my project",
      product: "Dossier",
      businessDomain: "Banking",
      businessOwner: "Business owner",
      productOwner: "Product owner",
      targetAudience: ["Customers"],
    },
  });
  expect(response.ok()).toBe(true);
  const created = (await response.json()).data;
  const id = created.metadata.projectId;
  const before = (await (await page.request.get(`/api/projects/${id}`)).json())
    .data;
  expect(before.prd).toBeNull();
  await page.addInitScript(() =>
    localStorage.setItem("specbuilder-interface-language", "es"),
  );
  await page.goto(`/?project=${id}&view=project-setup`);
  let writes = 0;
  page.on("request", (request) => {
    if (
      ["POST", "PATCH", "PUT", "DELETE"].includes(request.method()) &&
      new URL(request.url()).pathname.startsWith("/api/projects")
    )
      writes++;
  });
  await expect(page.getByTestId("view-prd")).toBeEnabled();
  await page.getByTestId("view-prd").click();
  await expect(page).toHaveURL(/\/examples\/brd\?language=es/);
  await expect(page.getByTestId("brd-example")).toContainText(
    "BRD de ejemplo / Solo lectura",
  );
  await expect(
    page.getByRole("heading", { name: "Resumen ejecutivo", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".brd-example-section")).toHaveCount(22);
  await expect(page.locator(".brd-example-requirement")).toHaveCount(9);
  await page
    .getByRole("combobox", { name: "Idioma", exact: true })
    .selectOption("en");
  await expect(
    page.getByRole("heading", { name: "Executive summary", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("brd-example")).toHaveAttribute("lang", "en");
  await page
    .getByRole("link", { name: "Back to project", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`project=${id}.*view=dashboard`));
  expect(writes).toBe(0);
  const after = (await (await page.request.get(`/api/projects/${id}`)).json())
    .data;
  expect(after).toEqual(before);
});
