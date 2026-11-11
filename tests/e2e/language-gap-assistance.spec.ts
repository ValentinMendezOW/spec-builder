import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { suggestClarificationBatch } from "@/lib/ai/clarification-batch";
import { applyClarificationBatch } from "@/lib/workflow/clarification-batch";
import { projectWorkspace } from "@/lib/ux/workspace";
import {
  addIntakeBlockers,
  refreshIntakeBlockers,
} from "@/lib/workflow/intake-blockers";
import type { CanonicalProject } from "@/lib/schemas";

function scenario() {
  const project = runDemoAction(
    createDemoStarterProject(),
    "analyze-readiness",
  );
  project.metadata.projectId = "demo";
  project.metadata.outputLanguage = "English";
  const template = project.clarificationQuestions[0]!;
  project.clarificationQuestions = [
    {
      ...template,
      questionId: "feedback-one",
      question: "Which customer group belongs to the pilot?",
      purpose: "Scope",
      status: "Open",
      sourceReferences: [],
    },
    {
      ...template,
      questionId: "feedback-two",
      question: "What measurable outcome should the pilot improve?",
      purpose: "Problem challenge",
      status: "Open",
      sourceReferences: [],
    },
  ];
  project.clarificationAnswers = [];
  project.intakeBlockers = [];
  project.readiness!.criticalBlockers = [];
  project.readiness!.clarificationQuestions = project.clarificationQuestions;
  project.workflowRuns.at(-1)!.state = "CLARIFICATION_REQUIRED";
  return project;
}
async function mockProject(page: Page, current: () => CanonicalProject) {
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: { data: { ...current(), workspace: projectWorkspace(current()) } },
    }),
  );
}

test("EN/ES switches authored discovery copy, persists after reload and preserves stored content and typed input", async ({
  page,
}) => {
  const project = scenario();
  const before = structuredClone(project);
  await mockProject(page, () => project);
  await page.goto("/?project=demo&view=readiness");
  await expect(page.getByTestId("readiness-screen")).toBeVisible();
  const selector = page.getByTestId("interface-language");
  await expect(selector.locator("option")).toHaveText(["EN", "ES"]);
  const selectorBox = await selector.boundingBox();
  const roleBox = await page.getByTestId("persona-selector").boundingBox();
  expect(selectorBox!.x + selectorBox!.width).toBeLessThanOrEqual(roleBox!.x);
  expect(
    Math.abs(
      selectorBox!.y +
        selectorBox!.height / 2 -
        (roleBox!.y + roleBox!.height / 2),
    ),
  ).toBeLessThan(1);
  const written = "Original draft text typed by the accountable owner.";
  await page.getByTestId("chat-input").fill(written);
  await selector.selectOption("es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByTestId("page-title")).toHaveText(
    "Descubrimiento y aclaraciones",
  );
  await expect(page.getByTestId("saved-content-language")).toContainText(
    "El idioma del documento es independiente de la interfaz.",
  );
  await expect(page.getByTestId("project-output-language")).toHaveValue(
    "English",
  );
  await expect(page.getByTestId("clarification-chat")).toContainText("Alcance");
  await expect(page.getByTestId("clarification-chat")).toContainText(
    "Para Product Owner",
  );
  await expect(page.getByTestId("clarification-chat")).toContainText(
    project.clarificationQuestions[0]!.question,
  );
  await expect(page.getByTestId("chat-input")).toHaveValue(written);
  await expect(page.getByTestId("suggest-gap-batch")).toHaveText(
    "Sugerir respuestas pendientes con IA",
  );
  await expect(page.getByTestId("readiness-screen")).toContainText(
    "2 respuestas humanas necesarias",
  );
  await expect(page.getByTestId("readiness-screen")).not.toContainText(
    "2 human answers needed",
  );
  await selector.selectOption("en");
  await expect(page.getByTestId("page-title")).toHaveText(
    "Readiness & clarifications",
  );
  await expect(page.getByTestId("saved-content-language")).toContainText(
    "Document language is independent of the interface.",
  );
  await expect(page.getByTestId("project-output-language")).toHaveValue(
    "English",
  );
  await expect(page.getByTestId("chat-input")).toHaveValue(written);
  await selector.selectOption("es");
  await page.reload();
  await expect(selector).toHaveValue("es");
  await expect(page.getByTestId("project-output-language")).toHaveValue(
    "English",
  );
  await expect(page.getByTestId("page-title")).toHaveText(
    "Descubrimiento y aclaraciones",
  );
  expect(project).toEqual(before);
});

test("one batch request creates editable AI drafts and only explicitly reviewed rows are recorded", async ({
  page,
}) => {
  let project = scenario();
  const before = structuredClone(project);
  let modelRequests = 0;
  const saves: unknown[] = [];
  await mockProject(page, () => project);
  await page.route("**/clarifications/suggest-batch", async (route) => {
    modelRequests++;
    const input = route.request().postDataJSON();
    expect(input.outputLanguage).toBe("Spanish");
    const { usage, ...result } = await suggestClarificationBatch(
      project,
      input,
    );
    expect(usage).toBeNull();
    return route.fulfill({ json: { data: result } });
  });
  await page.route("**/clarifications/batch", (route) => {
    const input = route.request().postDataJSON();
    saves.push(input);
    project = applyClarificationBatch(project, input);
    return route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    });
  });
  await page.goto("/?project=demo&view=readiness");
  await page.getByTestId("interface-language").selectOption("es");
  await page.getByTestId("suggest-gap-batch").click();
  const batch = page.getByTestId("clarification-batch");
  const first = page.getByTestId("batch-question-feedback-one");
  const second = page.getByTestId("batch-question-feedback-two");
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  expect(modelRequests).toBe(1);
  expect(project).toEqual(before);
  expect(saves).toEqual([]);
  await expect(page.getByTestId("save-gap-batch")).toBeDisabled();
  await expect(first.getByRole("checkbox")).not.toBeChecked();
  const reviewed =
    "El responsable confirma el grupo de clientes del piloto tras revisar las fuentes.";
  await first.getByRole("textbox").fill(reviewed);
  await first.getByRole("combobox").selectOption("Answered");
  await first.getByRole("checkbox").check();
  await first.getByRole("textbox").fill(reviewed + " Validado.");
  await expect(first.getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByTestId("save-gap-batch")).toBeDisabled();
  await first.getByRole("checkbox").check();
  await page.getByTestId("interface-language").selectOption("en");
  await expect(first.getByRole("textbox")).toHaveValue(reviewed + " Validado.");
  await expect(batch).toContainText("AI drafts for review / ES");
  const accessibility = await new AxeBuilder({ page })
    .include(".clarification-batch")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(accessibility.violations).toEqual([]);
  await page.getByTestId("save-gap-batch").click();
  await expect(first).toHaveCount(0);
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({
    answers: [
      {
        questionId: "feedback-one",
        disposition: "Answered",
        confirmed: true,
        response: reviewed + " Validado.",
      },
    ],
  });
  expect(project.clarificationAnswers).toHaveLength(1);
  expect(project.clarificationQuestions[1]!.status).toBe("Open");
  expect(project.metadata.outputLanguage).toBe("English");
  expect(project.sources).toEqual(before.sources);
  expect(project.approvals).toEqual([]);
  expect(project.prd).toBeNull();
});

test("deferring a contradiction advances the conversation and keeps an explicit owner decision path", async ({
  page,
}) => {
  let project = scenario();
  project.clarificationQuestions[0]!.purpose = "Contradiction";
  await mockProject(page, () => project);
  await page.route("**/api/projects/demo/actions", (route) => {
    const input = route.request().postDataJSON();
    project = runDemoAction(project, "answer-clarification", input.payload);
    return route.fulfill({
      json: { data: { ...project, workspace: projectWorkspace(project) } },
    });
  });
  await page.goto("/?project=demo&view=readiness");
  await page.getByRole("button", { name: "Defer", exact: true }).click();
  await expect(page.locator(".agent-chat__composer")).toHaveAttribute(
    "data-question-id",
    "feedback-two",
  );
  await page
    .getByRole("button", { name: "Not applicable", exact: true })
    .click();
  await expect(page.getByTestId("readiness-screen")).toContainText(
    "Review the deferred decisions before drafting",
  );
  await expect(page.getByTestId("readiness-recommended-action")).toHaveText(
    "Review decision",
  );
  await page.getByTestId("readiness-recommended-action").click();
  await expect(page.locator(".agent-chat__composer")).toHaveAttribute(
    "data-question-id",
    "feedback-one",
  );
  expect(project.clarificationQuestions[0]!.status).toBe("Deferred");
  expect(project.workflowRuns.at(-1)!.state).toBe("CLARIFICATION_REQUIRED");
  expect(project.approvals).toEqual([]);
});

test("blocker AI assistance fills a draft without recording evidence, confirmation or approval", async ({
  page,
}) => {
  const project = scenario();
  project.clarificationQuestions[0]!.purpose = "Contradiction";
  project.readiness!.criticalBlockers = [
    "An accountable owner must resolve the conflicting scope.",
  ];
  addIntakeBlockers(project, project.readiness!.criticalBlockers, "Readiness");
  refreshIntakeBlockers(project);
  const specificBlocker = project.intakeBlockers[0]!;
  const before = structuredClone(project);
  let suggestionRequests = 0;
  await mockProject(page, () => project);
  await page.route("**/clarifications/suggest", (route) => {
    suggestionRequests++;
    expect(route.request().postDataJSON()).toEqual({
      questionId: specificBlocker.questionId,
      outputLanguage: "Spanish",
      responseLanguage: "Spanish",
    });
    return route.fulfill({
      json: {
        data: {
          suggestion:
            "Propuesta: confirmar el alcance con el responsable de producto antes de redactar.",
          basis: "Proposed assumption",
          sourceReferences: [],
        },
      },
    });
  });
  await page.goto("/?project=demo&view=readiness");
  await page.getByTestId("interface-language").selectOption("es");
  const blocker = page.getByTestId(
    `intake-blocker-${specificBlocker.blockerId}`,
  );
  await blocker.locator(".intake-blocker__resolution > summary").click();
  await blocker
    .getByRole("button", { name: "Proponer respuesta con IA", exact: true })
    .click();
  await expect(blocker.getByRole("textbox").first()).toHaveValue(
    /^Propuesta: confirmar/,
  );
  await expect(blocker.getByRole("textbox").nth(1)).toHaveValue("");
  await expect(
    blocker.locator(".intake-blocker__confirmation input"),
  ).not.toBeChecked();
  await expect(
    blocker.getByRole("button", {
      name: "Registrar resolución del bloqueo",
      exact: true,
    }),
  ).toBeDisabled();
  expect(suggestionRequests).toBe(1);
  expect(project).toEqual(before);
});

test("bounded AI groups keep later questions reachable when earlier decisions are deferred", async ({
  page,
}) => {
  const project = scenario();
  const template = project.clarificationQuestions[0]!;
  project.clarificationQuestions = Array.from({ length: 65 }, (_, index) => ({
    ...template,
    questionId: `many-${index}`,
    question: `Which scope applies to case ${index}?`,
    status: "Deferred" as const,
  }));
  project.readiness!.clarificationQuestions = project.clarificationQuestions;
  const requests: string[][] = [];
  await mockProject(page, () => project);
  await page.route("**/clarifications/suggest-batch", async (route) => {
    const input = route.request().postDataJSON();
    requests.push(input.questionIds);
    const { usage, ...data } = await suggestClarificationBatch(project, input);
    expect(usage).toBeNull();
    return route.fulfill({ json: { data } });
  });
  await page.goto("/?project=demo&view=readiness");
  await page.getByTestId("suggest-gap-batch").click();
  await expect(page.getByTestId("batch-question-many-39")).toBeVisible();
  expect(requests[0]).toHaveLength(40);
  await page
    .getByRole("button", { name: "Discard drafts", exact: true })
    .click();
  await page.getByRole("button", { name: "Next group", exact: true }).click();
  await expect(page.getByTestId("clarification-batch")).toContainText(
    "Group 2 of 2",
  );
  await page.getByTestId("suggest-gap-batch").click();
  await expect(page.getByTestId("batch-question-many-64")).toBeVisible();
  expect(requests[1]).toHaveLength(25);
  expect(requests[1]![0]).toBe("many-40");
  expect(project.clarificationAnswers).toEqual([]);
  expect(project.approvals).toEqual([]);
});

test("compact workflow disclosure switches all five stage labels between EN and ES", async ({
  page,
}) => {
  const project = scenario();
  const before = structuredClone(project);
  await mockProject(page, () => project);
  await page.goto("/?project=demo&view=dashboard");
  await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
  const stages = page.locator(
    '[data-testid="persisted-workflow-progress"] ol button > span:nth-child(2)',
  );
  const english = [
    /^Discovery/,
    /^Drafting/,
    /^Quality review/,
    /^Human approval/,
    /^Export/,
  ];
  const spanish = [
    /^Descubrimiento/,
    /^Redacción/,
    /^Revisión de calidad/,
    /^Aprobación humana/,
    /^Exportación/,
  ];
  await expect(stages).toHaveText(english);
  await page.getByTestId("interface-language").selectOption("es");
  await expect(stages).toHaveText(spanish);
  await expect(page.getByTestId("page-title")).toHaveText(
    "Espacio de requisitos",
  );
  await expect(page.getByTestId("agent-team")).toContainText(
    "pasos coordinados",
  );
  await expect(page.getByTestId("agent-team")).not.toContainText(
    "Retrieves approved source passages",
  );
  await page.reload();
  await expect(stages).toHaveText(spanish);
  await page.getByTestId("interface-language").selectOption("en");
  await expect(stages).toHaveText(english);
  expect(project).toEqual(before);
});
