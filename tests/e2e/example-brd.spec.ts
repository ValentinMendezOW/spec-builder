import { expect, test } from "@playwright/test";

// An example opens in the actual authoring workspace, never a simplified renderer.
test("View BRD opens an independent editable example with the section index and quality scores", async ({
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
  const original = (await response.json()).data;
  const originalId = original.metadata.projectId;
  const before = (
    await (await page.request.get(`/api/projects/${originalId}`)).json()
  ).data;
  expect(before.prd).toBeNull();
  await page.addInitScript(() =>
    localStorage.setItem("specbuilder-interface-language", "es"),
  );
  await page.goto(`/?project=${originalId}&view=project-setup`);
  const opened = page.waitForResponse(
    (value) =>
      value.url().endsWith("/api/projects/examples/brd") &&
      value.request().method() === "POST",
  );
  await page.getByTestId("view-prd").click();
  const createdResponse = await opened;
  expect(createdResponse.ok()).toBe(true);
  // The action navigates to the new project immediately; obtain the saved
  // resource after navigation rather than reading an evicted response body.
  await expect(page).toHaveURL(/project=[^&]+.*view=prd-workspace/);
  const exampleId = new URL(page.url()).searchParams.get("project")!;
  const example = (
    await (await page.request.get(`/api/projects/${exampleId}`)).json()
  ).data;
  expect(exampleId).not.toBe(originalId);
  expect(example.prd.status).toBe("Draft");
  expect(example.approvals).toEqual([]);
  await expect(page).toHaveURL(
    new RegExp(`project=${exampleId}.*view=prd-workspace`),
  );
  await expect(page.getByTestId("actual-prd-document")).toBeVisible();
  await expect(page.locator(".prd-sections nav button")).toHaveCount(22);
  await expect(page.locator(".section-quality")).toHaveCount(22);
  const section = example.prd.sections[0];
  await page.getByTestId(`edit-section-${section.sectionId}`).click();
  const editor = page.locator(".prd-section-editor");
  const edited = `${section.content}\nAclaración revisada por el equipo de producto.`;
  await editor.getByRole("textbox").fill(edited);
  await editor
    .getByRole("button", { name: "Guardar sección", exact: true })
    .click();
  await expect(editor).toHaveCount(0);
  const saved = (
    await (await page.request.get(`/api/projects/${exampleId}`)).json()
  ).data;
  expect(
    saved.prd.sections.find(
      (entry: { sectionId: string }) => entry.sectionId === section.sectionId,
    ).content,
  ).toBe(edited);
  expect(saved.modelUsage).toEqual(example.modelUsage);
  expect(
    (await (await page.request.get(`/api/projects/${originalId}`)).json()).data,
  ).toEqual(before);
  await page.reload();
  await expect(page.getByTestId("actual-prd-document")).toContainText(
    "Aclaración revisada por el equipo de producto.",
  );
  await expect(page.locator(".section-quality")).toHaveCount(22);
});
