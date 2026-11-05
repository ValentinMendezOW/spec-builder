import { expect, test, type Page } from "@playwright/test";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { projectWorkspace } from "@/lib/ux/workspace";

function scenario() {
  const project = runDemoAction(
    createDemoStarterProject(),
    "analyze-readiness",
  );
  project.metadata.projectId = "demo";
  const template = project.clarificationQuestions[0]!;
  project.clarificationQuestions = [
    {
      ...template,
      questionId: "demo-scope",
      question: "Which channels belong to the pilot?",
      purpose: "Scope" as const,
      status: "Open" as const,
      sourceReferences: [],
    },
    {
      ...template,
      questionId: "demo-outcome",
      question: "Which outcome should improve?",
      purpose: "Problem challenge" as const,
      status: "Open" as const,
      sourceReferences: [],
    },
    {
      ...template,
      questionId: "demo-retention",
      question: "Which retention window applies?",
      purpose: "Contradiction" as const,
      status: "Open" as const,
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

async function mockProject(page: Page, enabled: boolean) {
  const project = scenario();
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: {
        data: {
          ...project,
          workspace: projectWorkspace(project),
          runtime: {
            demoShortcutsEnabled: enabled,
            liveModelMissingKey: false,
          },
        },
      },
    }),
  );
  return project;
}

test("demo examples require explicit human confirmation and prefill, never submit, the separate conflict", async ({
  page,
}) => {
  const project = await mockProject(page, true);
  const writes: Record<string, unknown>[] = [];
  const suggestion =
    "Ejemplo de demo: propongo 30 días para reutilización y eliminación al terminar la ventana, sujeto a revisión humana.";
  await page.route("**/clarifications/suggest-batch", (route) => {
    const input = route.request().postDataJSON();
    expect(input.demoFixture).toBe(true);
    expect(input.outputLanguage).toBe("Spanish");
    return route.fulfill({
      json: {
        data: {
          inputFingerprint: "a".repeat(64),
          demoFixture: true,
          humanReviewRequired: true,
          model: "demo-intake-agent",
          latencyMs: 0,
          totalTokens: 0,
          suggestions: project.clarificationQuestions.map((question) => ({
            questionId: question.questionId,
            suggestion:
              question.questionId === "demo-retention"
                ? suggestion
                : `Ejemplo de demo: respuesta revisable para ${question.questionId}.`,
            basis: "Proposed assumption",
            rationale: "Ejemplo de demo para revisión humana.",
            sourceReferences: [],
            requiresSpecificResolution:
              question.questionId === "demo-retention",
          })),
        },
      },
    });
  });
  await page.route("**/clarifications/batch", (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        data: {
          ...project,
          workspace: projectWorkspace(project),
          runtime: { demoShortcutsEnabled: true },
        },
      },
    });
  });
  const actions: unknown[] = [];
  await page.route("**/api/projects/demo/actions", (route) => {
    actions.push(route.request().postDataJSON());
    return route.fulfill({
      status: 409,
      json: { error: { message: "Unexpected action" } },
    });
  });
  await page.goto("/?project=demo&view=readiness");
  await page.getByTestId("interface-language").selectOption("es");
  await page.getByTestId("complete-demo-discovery").click();
  const batch = page.getByTestId("clarification-batch");
  await expect(batch).toContainText("Ejemplo de demo / ES");
  await expect(batch.getByRole("checkbox")).toHaveCount(2);
  for (const checkbox of await batch.getByRole("checkbox").all())
    await expect(checkbox).not.toBeChecked();
  await expect(page.getByTestId("save-gap-batch")).toBeDisabled();
  expect(writes).toEqual([]);
  expect(actions).toEqual([]);
  await page.getByTestId("confirm-demo-discovery").click();
  await expect(batch.getByRole("checkbox")).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    demoFixture: true,
    answers: [
      {
        questionId: "demo-scope",
        confirmed: true,
        disposition: "Continue with assumption",
      },
      {
        questionId: "demo-outcome",
        confirmed: true,
        disposition: "Continue with assumption",
      },
    ],
  });
  await expect(page.getByTestId("chat-input")).toHaveValue(suggestion);
  await expect(page.locator(".agent-chat__composer")).toHaveAttribute(
    "data-question-id",
    "demo-retention",
  );
  expect(actions).toEqual([]);
  expect(project.approvals).toEqual([]);
  expect(project.prd).toBeNull();
});

test("a demo project does not expose fixture shortcuts when server demo mode is disabled", async ({
  page,
}) => {
  await mockProject(page, false);
  await page.goto("/?project=demo&view=readiness");
  await expect(page.getByTestId("suggest-gap-batch")).toBeVisible();
  await expect(page.getByTestId("complete-demo-discovery")).toHaveCount(0);
  await expect(page.getByTestId("confirm-demo-discovery")).toHaveCount(0);
  await page.getByTestId("interface-language").selectOption("es");
  await expect(page.getByTestId("complete-demo-discovery")).toHaveCount(0);
});

test("a missing live-provider key is explained on Dashboard and Settings in the selected language", async ({
  page,
}) => {
  const project = scenario();
  project.metadata.demoMode = false;
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: {
        data: {
          ...project,
          workspace: projectWorkspace(project),
          runtime: { demoShortcutsEnabled: false, liveModelMissingKey: true },
        },
      },
    }),
  );
  await page.goto("/?project=demo&view=dashboard");
  await expect(page.getByTestId("missing-provider-notice")).toContainText(
    "server has no API key",
  );
  await page.getByTestId("interface-language").selectOption("es");
  await expect(page.getByTestId("missing-provider-notice")).toContainText(
    "OPENAI_API_KEY",
  );
  await expect(page.getByTestId("missing-provider-notice")).not.toContainText(
    "server has no API key",
  );
  await page.goto("/?project=demo&view=settings");
  await expect(page.getByTestId("missing-provider-notice")).toContainText(
    "DEMO_MODE=true",
  );
  await expect(page.getByTestId("missing-provider-notice")).not.toContainText(
    "server has no API key",
  );
  await expect(page.getByTestId("complete-demo-discovery")).toHaveCount(0);
});

test("a retained question on an existing draft explains the closed composer without mutating on navigation", async ({
  page,
}) => {
  const project = createDemoProject();
  project.metadata.projectId = "demo";
  const question = scenario().clarificationQuestions[0]!;
  project.clarificationQuestions = [question];
  project.clarificationAnswers = [];
  project.readiness!.clarificationQuestions = [question];
  const mutations: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/api/projects/"))
      mutations.push(request.url());
  });
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({
      json: {
        data: {
          ...project,
          workspace: projectWorkspace(project),
          runtime: { demoShortcutsEnabled: true, liveModelMissingKey: false },
        },
      },
    }),
  );
  await page.goto("/?project=demo&view=readiness");
  await page.getByTestId("interface-language").selectOption("es");
  const chat = page.getByTestId("clarification-chat");
  await expect(chat).toContainText(
    "Las preguntas están cerradas para esta versión del documento",
  );
  await expect(
    chat.getByRole("button", { name: "Iniciar nueva versión", exact: true }),
  ).toBeEnabled();
  await expect(
    chat.getByRole("button", { name: "Restablecer demostración", exact: true }),
  ).toBeEnabled();
  const composer = page.locator(".agent-chat__composer");
  await expect(composer).toHaveAttribute(
    "data-question-id",
    question.questionId,
  );
  await expect(composer.getByRole("status")).toContainText(
    "Las preguntas están cerradas para esta versión",
  );
  for (const button of await composer.getByRole("button").all()) {
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).toHaveAttribute("title", /cerradas para esta versión/);
  }
  await expect(composer.getByRole("button")).toHaveCount(4);
  await page.getByTestId("interface-language").selectOption("en");
  await expect(chat).toContainText(
    "These questions are closed for this document version.",
  );
  await expect(composer.getByRole("status")).toContainText(
    "Questions are closed for this version.",
  );
  expect(mutations).toEqual([]);
});

test("an in-progress suggestion visibly explains why the composer is disabled", async ({
  page,
}) => {
  await mockProject(page, true);
  let release: (() => void) | undefined;
  const responseReady = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/clarifications/suggest-batch", async (route) => {
    await responseReady;
    await route.fulfill({
      status: 503,
      json: { error: { message: "Suggestion unavailable for this test." } },
    });
  });
  await page.goto("/?project=demo&view=readiness");
  await page.getByTestId("interface-language").selectOption("es");
  await page.getByTestId("suggest-gap-batch").click();
  try {
    const composer = page.locator(".agent-chat__composer");
    await expect(composer.getByRole("status")).toContainText(
      "Hay una operación en curso",
    );
    for (const button of await composer.getByRole("button").all()) {
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute("aria-disabled", "true");
      await expect(button).toHaveAttribute("title", /operación en curso/);
    }
    await expect(
      page.getByTestId("clarification-chat").locator(".spinner"),
    ).toBeVisible();
  } finally {
    release?.();
  }
  await expect(page.getByTestId("answer-questions-with-ai")).toBeEnabled();
});
