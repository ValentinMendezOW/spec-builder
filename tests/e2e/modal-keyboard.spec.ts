import { expect, test } from "@playwright/test";
import type { CanonicalProject } from "@/lib/schemas";

test("source evidence modal contains keyboard focus and restores its opener without changing project records", async ({
  page,
  request,
}) => {
  const initial = await request.get("/api/projects/demo");
  expect(initial.ok()).toBeTruthy();
  const before = (await initial.json()).data as CanonicalProject;
  const source = before.sources.find(
    (entry) => entry.included && entry.chunks.length > 0,
  );
  expect(source).toBeDefined();
  await page.goto("/?project=demo&view=sources");
  const opener = page
    .locator(".source-row")
    .filter({ hasText: source!.filename })
    .first();
  await expect(opener).toBeVisible();
  await opener.focus();
  await opener.press("Enter");
  const dialog = page.getByTestId("source-viewer");
  await expect(dialog).toBeVisible();
  const headerClose = dialog.getByRole("button", {
    name: "Close source viewer",
    exact: true,
  });
  const footerClose = dialog.getByRole("button", {
    name: "Close viewer",
    exact: true,
  });
  const passages = dialog.getByRole("region", {
    name: "Extracted source passages",
    exact: true,
  });
  await expect(passages).toHaveAttribute("tabindex", "0");
  await expect
    .poll(() =>
      dialog.evaluate((element) => element.contains(document.activeElement)),
    )
    .toBe(true);
  await expect(dialog.locator("#source-viewer-title")).toBeFocused();

  // Both close controls and the keyboard-scrollable passages participate in the cycle.
  await page.keyboard.press("Tab");
  await expect(headerClose).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(passages).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(footerClose).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(headerClose).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(footerClose).toBeFocused();

  // Programmatic or assistive-technology focus cannot fall behind the modal either.
  await page
    .getByTestId("nav-dashboard")
    .evaluate((element) => element.focus());
  await expect(footerClose).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();

  const final = await request.get("/api/projects/demo");
  expect(final.ok()).toBeTruthy();
  const after = (await final.json()).data as CanonicalProject;
  expect(after.sources).toEqual(before.sources);
  expect(after.prd).toEqual(before.prd);
  expect(after.prdVersions).toEqual(before.prdVersions);
  expect(after.approvals).toEqual(before.approvals);
  expect(after.auditEvents).toEqual(before.auditEvents);
  expect(after.modelUsage).toEqual(before.modelUsage);
});
