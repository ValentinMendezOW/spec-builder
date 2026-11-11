import { expect, test } from "@playwright/test";
import type { CanonicalProject } from "@/lib/schemas";

test("the declared local author survives reload and is recorded on the actual UI action", async ({
  page,
  request,
}) => {
  const created = await request.post("/api/projects/examples/brd", {
    data: { language: "en" },
  });
  expect(created.ok()).toBe(true);
  const project = (await created.json()).data as CanonicalProject;
  await page.goto(`/?project=${project.metadata.projectId}`);
  await page.getByTestId("persona-selector").click();
  await page.locator("#local-author-name").fill("Ana Rivera");
  await page
    .getByRole("menuitemradio", { name: "App Owner", exact: true })
    .click();
  const original = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("specbuilder.local-identity.v1")!),
  );
  await page.reload();
  await expect(page.getByTestId("persona-selector")).toContainText(
    "Ana Rivera / App Owner",
  );
  await page.getByTestId("persona-selector").click();
  await page
    .getByRole("menuitemradio", { name: "Tech Lead", exact: true })
    .click();
  const actionRequest = page.waitForRequest(
    (entry) => entry.method() === "POST" && entry.url().endsWith("/actions"),
  );
  await page.getByTestId("workflow-next-step").click();
  const sent = await actionRequest;
  expect(
    JSON.parse(decodeURIComponent(sent.headers()["x-specbuilder-actor"]!)),
  ).toEqual({ id: original.id, name: "Ana Rivera", role: "Tech Lead" });
  const response = await sent.response();
  expect(response?.ok()).toBe(true);
  const saved = (await response!.json()).data as CanonicalProject;
  expect(saved.auditEvents.at(-1)).toMatchObject({
    actorId: original.id,
    actorDisplayName: "Ana Rivera",
    actorRole: "Tech Lead",
    identityKind: "local-declared",
  });
  expect(saved.approvals).toEqual([]);
});

for (const language of ["en", "es"] as const) {
  test(`decision chronology preserves authors and canonical changes in ${language}`, async ({
    page,
    request,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    const created = await request.post("/api/projects/examples/brd", {
      data: { language },
    });
    expect(created.ok()).toBe(true);
    const initial = (await created.json()).data as CanonicalProject;
    const id = initial.metadata.projectId;
    const section = initial.prd!.sections[0]!;
    let saved = initial;
    for (const [index, name, role] of [
      [1, "Ana Rivera", "App Owner"],
      [2, "Luis Torres", "Tech Lead"],
    ] as const) {
      const edited = await request.post(`/api/projects/${id}/actions`, {
        headers: {
          "x-correlation-id": `decision-ui-${language}-${id}-${index}`,
          "x-specbuilder-actor": encodeURIComponent(
            JSON.stringify({ id: `person-${index}`, name, role }),
          ),
        },
        data: {
          action: "SAVE_PRD",
          payload: {
            sectionId: section.sectionId,
            content: `${section.content}\nCambio revisado ${index}.`,
            changeReason: `Motivo registrado ${index}.`,
          },
        },
      });
      expect(edited.ok(), `SAVE_PRD returned HTTP ${edited.status()}`).toBe(
        true,
      );
      saved = (await edited.json()).data as CanonicalProject;
    }
    const decisions = saved.auditEvents.filter(
      (event) => event.decision?.kind === "requirement-edit",
    );
    expect(decisions).toHaveLength(2);
    expect(decisions.map((event) => event.actorDisplayName)).toEqual([
      "Ana Rivera",
      "Luis Torres",
    ]);
    const latest = decisions[1]!;
    await page.addInitScript(
      (value) => localStorage.setItem("specbuilder-interface-language", value),
      language,
    );
    await page.goto(`/?project=${id}&view=traceability`);
    const timeline = page.getByTestId("decisions-timeline");
    await expect(timeline).toBeVisible();
    await timeline
      .getByRole("combobox", {
        name: language === "es" ? "Tipo" : "Type",
        exact: true,
      })
      .selectOption("requirement-edit");
    await expect(timeline.locator(".decision-entry")).toHaveCount(2);
    const lastEntry = page.locator(`[id="decision-${latest.eventId}"]`);
    await expect(lastEntry).toContainText("Luis Torres / Tech Lead");
    await expect(lastEntry).toContainText(
      language === "es"
        ? "Identidad local declarada"
        : "Locally declared identity",
    );
    await lastEntry
      .getByRole("button", {
        name:
          language === "es"
            ? "Consultar antes y después"
            : "Inspect before and after",
      })
      .click();
    await expect(
      lastEntry.locator(".decision-comparison__columns"),
    ).toBeVisible();
    await expect(
      lastEntry.locator(".decision-comparison__columns section").nth(0),
    ).toContainText("Cambio revisado 1.");
    await expect(
      lastEntry.locator(".decision-comparison__columns section").nth(1),
    ).toContainText("Cambio revisado 2.");
    await timeline.evaluate((element) =>
      window.scrollTo(
        0,
        element.getBoundingClientRect().top + window.scrollY - 110,
      ),
    );
    await page.screenshot({
      path: testInfo.outputPath("timeline-desktop.png"),
    });
    await timeline
      .getByRole("combobox", {
        name: language === "es" ? "Autor" : "Author",
        exact: true,
      })
      .selectOption({ label: "Ana Rivera / App Owner" });
    await expect(timeline.locator(".decision-entry")).toHaveCount(1);
    await expect(timeline.locator(".decision-entry")).toContainText(
      language === "es" ? "Sustituida" : "Superseded",
    );
    await page
      .getByTestId("interface-language")
      .selectOption(language === "es" ? "en" : "es");
    await expect(timeline.locator(".decision-entry")).toHaveCount(1);
    await expect(timeline).toContainText("Ana Rivera / App Owner");
    await page.getByTestId("interface-language").selectOption(language);
    await page.getByTestId("nav-run-history").click();
    await page.getByTestId("version-decisions").click();
    await expect(timeline).toBeVisible();
    await expect(
      timeline.getByRole("combobox", {
        name: language === "es" ? "Versión" : "Version",
        exact: true,
      }),
    ).toHaveValue(saved.prd!.version);
    const afterInspection = (
      await (await request.get(`/api/projects/${id}`)).json()
    ).data as CanonicalProject;
    expect(afterInspection.auditEvents).toEqual(saved.auditEvents);
    expect(afterInspection.approvals).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    // The responsive sidebar animates off canvas; verify its settled geometry
    // rather than capturing a transient overlay during the 180 ms transition.
    await expect
      .poll(() =>
        page
          .getByTestId("sidebar")
          .evaluate((element) => element.getBoundingClientRect().right),
      )
      .toBeLessThanOrEqual(0);
    await expect(timeline).toBeVisible();
    expect(
      await timeline.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    await timeline.evaluate((element) =>
      window.scrollTo(
        0,
        element.getBoundingClientRect().top + window.scrollY - 110,
      ),
    );
    await page.screenshot({ path: testInfo.outputPath("timeline-mobile.png") });
  });
}
