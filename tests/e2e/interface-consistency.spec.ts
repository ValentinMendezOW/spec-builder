import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { createDemoProject } from "@/fixtures/demo-project";
import { projectWorkspace } from "@/lib/ux/workspace";
import { demoAgentTranslation } from "@/lib/i18n/agent-translation-demo";
import type { CanonicalProject } from "@/lib/schemas";

async function preserveProject(page: Page, project: CanonicalProject) {
  await page.route(/\/api\/projects\/[^/]+$/, (route) =>
    route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    }),
  );
}

test("one locale controls all main views, export search and role labels through EN/ES/EN and reload", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const project = createDemoProject();
  const before = structuredClone(project);
  let mutations = 0;
  page.on("request", (request) => {
    if (request.method() === "POST") mutations++;
  });
  await preserveProject(page, project);
  await page.goto("/?project=demo&view=dashboard");
  const selector = page.getByTestId("interface-language");
  await selector.selectOption("es");
  const views = [
    ["dashboard", "dashboard-screen", "Espacio de requisitos"],
    ["readiness", "readiness-screen", "Descubrimiento y aclaraciones"],
    [
      "quality-review",
      "quality-review-screen",
      "Revisión de la Guía de Calidad",
    ],
    ["traceability", "sources-traceability", "Fuentes y trazabilidad"],
    ["exports", "exports-screen", "Exportaciones"],
    ["settings", "settings-screen", "Configuración"],
  ] as const;
  for (const [view, screen, title] of views) {
    await page.getByTestId(`nav-${view}`).click();
    await expect(page.getByTestId(screen)).toBeVisible();
    await expect(page.getByTestId(screen)).toContainText(title);
    await expect(selector).toHaveValue("es");
  }
  await expect(
    page
      .getByTestId("settings-screen")
      .getByText("Responsable de producto", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByTestId("settings-screen")
      .getByText("Product Owner", { exact: true }),
  ).toHaveCount(0);
  await page.getByTestId("nav-exports").click();
  const search = page.getByRole("textbox", { name: "Buscar una exportación" });
  await search.fill("tecnico");
  await expect(
    page.getByTestId("exports-list").locator(".export-row"),
  ).toHaveCount(1);
  await expect(page.getByTestId("exports-list")).toContainText(
    "Anexo de requisitos técnicos",
  );
  await expect(page.getByTestId("exports-list")).toContainText("TÉCNICO");
  await expect(page.getByTestId("exports-list")).not.toContainText("TECHNICAL");
  await mkdir(".runtime/language-review", { recursive: true });
  await page.screenshot({
    path: ".runtime/language-review/spec-exports-es.png",
    fullPage: false,
  });
  await page.reload();
  await expect(selector).toHaveValue("es");
  await expect(page.getByTestId("exports-screen")).toContainText(
    "Anexo de requisitos técnicos",
  );
  await selector.selectOption("en");
  await expect(page.getByTestId("exports-screen")).toContainText(
    "Technical requirements annex",
  );
  await expect(page.getByTestId("exports-screen")).not.toContainText(
    "Anexo de requisitos técnicos",
  );
  await page.getByRole("textbox", { name: "Find an export" }).fill("technical");
  await expect(
    page.getByTestId("exports-list").locator(".export-row"),
  ).toHaveCount(1);
  for (const [view, screen] of views) {
    await page.getByTestId(`nav-${view}`).click();
    await expect(page.getByTestId(screen)).toBeVisible();
    await expect(selector).toHaveValue("en");
  }
  await page.reload();
  await expect(selector).toHaveValue("en");
  expect(mutations).toBe(0);
  expect(project).toEqual(before);
});

test("old agent content translates only on explicit request, keeps original available and preserves evidence and human answers", async ({
  page,
}) => {
  const project = createDemoProject();
  const question = project.clarificationQuestions.find(
    (entry) => entry.questionId === "cq-retention",
  )!;
  const source = project.sources[0]!;
  const chunk = source.chunks[0]!;
  question.sourceReferences = [
    {
      documentId: source.documentId,
      chunkId: chunk.chunkId,
      pageNumber: chunk.pageNumber,
      sectionHeading: chunk.sectionHeading,
      sourceAuthority: source.authority,
      shortEvidenceSnippet: chunk.text.slice(0, 180),
    },
  ];
  const before = structuredClone(project);
  let translations = 0;
  await preserveProject(page, project);
  await page.route("**/display-translation", async (route) => {
    translations++;
    const input = route.request().postDataJSON();
    expect(input).toEqual({
      locator: { kind: "question", id: question.questionId, field: "question" },
      targetLanguage: "es",
      expectedHash: createHash("sha256")
        .update(question.question)
        .digest("hex"),
    });
    await route.fulfill({
      json: {
        data: {
          text: demoAgentTranslation(question.question, "es"),
          targetLanguage: "es",
          originalText: question.question,
          originalHash: input.expectedHash,
          model: "offline-curated-translation",
          mode: "demo",
          generatedAt: "2026-10-28T12:00:00.000Z",
        },
      },
    });
  });
  await page.goto("/?project=demo&view=readiness");
  await page.getByTestId("interface-language").selectOption("es");
  const current = page.locator(`#current-clarification-${question.questionId}`);
  const prose = current.getByTestId(
    `agent-translation-question-${question.questionId}-question`,
  );
  await expect(prose).toContainText(question.question);
  await expect(prose.getByText("Original", { exact: true })).toBeVisible();
  expect(translations).toBe(0);
  await prose
    .getByRole("button", { name: "Traducir al español", exact: true })
    .click();
  await expect(prose).toContainText(
    demoAgentTranslation(question.question, "es")!,
  );
  await expect(prose).toContainText("Traducción de demostración");
  expect(translations).toBe(1);
  await prose
    .getByRole("button", { name: "Ver original", exact: true })
    .click();
  await expect(prose).toContainText(question.question);
  await prose
    .getByRole("button", { name: "Ver traducción", exact: true })
    .click();
  await current
    .getByText("Consultar evidencia de las fuentes", { exact: true })
    .click();
  await expect(current).toContainText(
    question.sourceReferences[0]!.shortEvidenceSnippet,
  );
  for (const answer of project.clarificationAnswers)
    await expect(page.getByTestId("clarification-chat")).toContainText(
      answer.response,
    );
  await mkdir(".runtime/language-review", { recursive: true });
  await page.screenshot({
    path: ".runtime/language-review/spec-agent-translation-es.png",
    fullPage: false,
  });
  await page.getByTestId("interface-language").selectOption("en");
  await expect(prose).toContainText(question.question);
  expect(translations).toBe(1);
  expect(project).toEqual(before);
});

test("active operation errors and notices follow locale changes while original diagnostics stay exact", async ({
  page,
}) => {
  const project = createDemoProject();
  const before = structuredClone(project);
  await preserveProject(page, project);
  let calls = 0;
  await page.route(/\/api\/projects\/[^/]+\/actions$/, async (route) => {
    calls++;
    expect(route.request().postDataJSON()).toMatchObject({
      action: "RUN_REVIEW",
      payload: { responseLanguage: calls === 1 ? "Spanish" : "English" },
    });
    await route.fulfill(
      calls === 1
        ? {
            status: 422,
            json: {
              error: {
                message: "Request validation failed. sourceId: Invalid UUID",
              },
            },
          }
        : {
            json: {
              data: { ...project, workspace: projectWorkspace(project) },
            },
          },
    );
  });
  await page.goto("/?project=demo&view=quality-review");
  const selector = page.getByTestId("interface-language");
  await selector.selectOption("es");
  await page.getByTestId("workspace-reassess-quality").click();
  await expect(page.getByTestId("workflow-error")).toContainText(
    "La solicitud no supera la validación.",
  );
  await page
    .getByTestId("workflow-error")
    .getByText("Detalles originales del diagnóstico", { exact: true })
    .click();
  await expect(page.getByTestId("workflow-error")).toContainText(
    "sourceId: Invalid UUID",
  );
  await selector.selectOption("en");
  await expect(page.getByTestId("workflow-error")).toContainText(
    "Request validation failed.",
  );
  await expect(page.getByTestId("workflow-error")).toContainText(
    "sourceId: Invalid UUID",
  );
  await page.getByTestId("workspace-reassess-quality").click();
  await expect(page.getByTestId("workflow-notice")).toHaveText(
    /Run Review completed\./,
  );
  await selector.selectOption("es");
  await expect(page.getByTestId("workflow-notice")).toHaveText(
    /Revisión de calidad: completado\./,
  );
  await selector.selectOption("en");
  await expect(page.getByTestId("workflow-notice")).toHaveText(
    /Run Review completed\./,
  );
  expect(project).toEqual(before);
});
