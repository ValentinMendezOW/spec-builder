import { expect, test, type Page } from "@playwright/test";
import { completeGuidedSetup } from "@/tests/e2e/guided-setup";

import type { CanonicalProject } from "@/lib/schemas";
import { demoIntakeAnswer } from "@/tests/e2e/demo-intake";

async function declareLocalAuthor(page: Page) {
  await page.getByTestId("persona-selector").click();
  await page.locator("#local-author-name").fill("Mariana López");
  await page
    .getByRole("menuitemradio", { name: "App Owner", exact: true })
    .click();
  const identity = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("specbuilder.local-identity.v1")!) as {
        id: string;
        name: string;
        role: string;
      },
  );
  expect(identity).toMatchObject({ name: "Mariana López", role: "App Owner" });
  expect(identity.id).toMatch(/^local-/);
  expect(identity.id).not.toBe("app-owner");
  return identity;
}

type VoiceActivity = {
  speechApiReads: number;
  recognizersCreated: number;
  recognitionStarts: number;
  microphoneRequests: number;
};

async function monitorPausedVoice(page: Page, supported = true) {
  await page.addInitScript((hasSpeechSupport) => {
    const activity = {
      speechApiReads: 0,
      recognizersCreated: 0,
      recognitionStarts: 0,
      microphoneRequests: 0,
    };
    Object.defineProperty(window, "__pausedVoiceActivity", {
      value: activity,
      configurable: true,
    });
    class SpeechRecognition {
      lang = "en-US";
      continuous = false;
      interimResults = false;
      onresult = null;
      onerror = null;
      onend = null;
      constructor() {
        activity.recognizersCreated++;
      }
      start() {
        activity.recognitionStarts++;
      }
      stop() {}
      abort() {}
    }
    // Supported APIs must remain entirely untouched while the feature is paused.
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
      Object.defineProperty(window, name, {
        configurable: true,
        get() {
          activity.speechApiReads++;
          return hasSpeechSupport ? SpeechRecognition : undefined;
        },
      });
    }
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        async getUserMedia() {
          activity.microphoneRequests++;
          return new MediaStream();
        },
      },
    });
  }, supported);
}

async function expectVoicePaused(page: Page) {
  await expect(page.locator(".voice-input")).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /^(Start recording|Use reviewed transcript)$/,
    }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Review voice transcript")).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as Window & { __pausedVoiceActivity?: VoiceActivity })
          .__pausedVoiceActivity,
    ),
  ).toEqual({
    speechApiReads: 0,
    recognizersCreated: 0,
    recognitionStarts: 0,
    microphoneRequests: 0,
  });
}

test.beforeEach(async ({ request }) => {
  expect(
    (
      await request.post("/api/projects/demo/actions", {
        data: { action: "RESET_DEMO", payload: {} },
      })
    ).ok(),
  ).toBeTruthy();
});

test("paused voice leaves written clarification editable until a separate human send", async ({
  page,
}) => {
  await monitorPausedVoice(page);
  const actions: Array<{ action: string; payload: Record<string, unknown> }> =
    [];
  const project = {
    metadata: {
      projectId: "demo",
      name: "Written intake",
      product: "Onboarding",
      demoMode: true,
    },
    sources: [],
    clarificationQuestions: [
      {
        questionId: "problem",
        question: "Which underlying problem should this request solve?",
        rationale: "Understand the desired outcome before choosing a feature.",
        priority: "High",
        targetRole: "Product Owner",
        purpose: "Problem challenge",
        status: "Open",
      },
    ],
    clarificationAnswers: [],
    workflowRuns: [{ state: "CLARIFICATION_REQUIRED" }],
    prd: null,
    qualityReport: null,
    reviewFindings: [],
  };
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({ json: { data: project } }),
  );
  await page.route(/\/api\/projects\/demo\/actions$/, (route) => {
    actions.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        data: {
          ...project,
          clarificationQuestions: [
            { ...project.clarificationQuestions[0], status: "Answered" },
          ],
          clarificationAnswers: [
            {
              answerId: "written-answer",
              questionId: "problem",
              response: actions[0]?.payload.answer,
              answeredBy: actions[0]?.payload.actorDisplayName,
              disposition: "Answered",
            },
          ],
          workflowRuns: [{ state: "READY_TO_GENERATE" }],
        },
      },
    });
  });
  const response = await page.goto("/");
  const localIdentity = await declareLocalAuthor(page);
  expect(response?.headers()["permissions-policy"]).toContain(
    "microphone=(self)",
  );
  await page.getByTestId("nav-readiness").click();
  await expectVoicePaused(page);
  await expect(page.getByTestId("chat-input")).toHaveValue("");
  await expect(page.getByTestId("send-chat-answer")).toBeDisabled();
  const answer =
    "Reduce avoidable onboarding delays while retaining the compliance review.";
  await page.getByTestId("chat-input").fill(answer);
  await expect(page.getByTestId("chat-input")).toHaveValue(answer);
  await expect(page.getByTestId("send-chat-answer")).toBeEnabled();
  expect(actions).toEqual([]);
  await page.getByTestId("send-chat-answer").click();
  await expect(page.getByTestId("chat-input")).toHaveCount(0);
  expect(actions).toEqual([
    {
      action: "ANSWER_CLARIFICATION",
      payload: {
        questionId: "problem",
        answer:
          "Reduce avoidable onboarding delays while retaining the compliance review.",
        disposition: "Answered",
        actorId: localIdentity.id,
        actorDisplayName: localIdentity.name,
        responseLanguage: "English",
      },
    },
  ]);
  await expectVoicePaused(page);
});

test("stakeholders can record input and open their tailored discovery questions", async ({
  page,
}) => {
  await monitorPausedVoice(page);
  await page.goto("/");
  await page.getByTestId("nav-project-setup").click();
  await expectVoicePaused(page);
  await completeGuidedSetup(page, `Stakeholder discovery ${Date.now()}`);
  await page.getByTestId("save-project-setup").click();
  await expect(page.getByTestId("sources-screen")).toBeVisible();
  await page.getByTestId("nav-readiness").click();
  const checklist = page.getByTestId("stakeholder-checklist");
  await checklist.locator(".stakeholder-add > summary").click();
  await checklist
    .getByLabel("Stakeholder name", { exact: true })
    .fill("Ana Operations");
  await checklist
    .getByRole("combobox", { name: "Stakeholder role", exact: true })
    .selectOption("Product Owner");
  await checklist
    .getByRole("button", { name: "Add stakeholder", exact: true })
    .click();
  const entry = checklist
    .locator(".stakeholder-entry")
    .filter({ hasText: "Ana Operations" });
  await entry.locator(":scope > summary").click();
  await entry.getByLabel("Contribution status").selectOption("Contributed");
  await entry
    .getByLabel("Stakeholder input", { exact: true })
    .fill(
      "Operations needs an accountable case owner and evidence of a measurable reduction in avoidable onboarding delays.",
    );
  await expectVoicePaused(page);
  const projectId = new URL(page.url()).searchParams.get("project");
  expect(projectId).not.toBeNull();
  const beforeSave = (
    await (await page.request.get(`/api/projects/${projectId}`)).json()
  ).data as CanonicalProject;
  expect(
    beforeSave.stakeholderInputs.find(
      (stakeholder) => stakeholder.name === "Ana Operations",
    ),
  ).toMatchObject({ inputStatus: "Pending", response: "" });
  await entry.getByRole("button", { name: "Save stakeholder input" }).click();
  await expect(entry.locator(":scope > summary")).toContainText("Contributed");
  const saved = (
    await (await page.request.get(`/api/projects/${projectId}`)).json()
  ).data as CanonicalProject;
  expect(
    saved.stakeholderInputs.find(
      (stakeholder) => stakeholder.name === "Ana Operations",
    ),
  ).toMatchObject({
    inputStatus: "Contributed",
    targetRole: "Product Owner",
    response:
      "Operations needs an accountable case owner and evidence of a measurable reduction in avoidable onboarding delays.",
  });
  await page.getByTestId("run-readiness").click();
  await expect(page.locator(".discovery-question-list")).toContainText(
    "Problem challenge",
  );
  await expect(
    checklist
      .locator(".stakeholder-entry")
      .filter({ hasText: "Ana Operations" }),
  ).toContainText("Contributed");
  await expectVoicePaused(page);
  await page.reload();
  await page.getByTestId("nav-readiness").click();
  await expect(page.getByTestId("stakeholder-checklist")).toContainText(
    "Ana Operations",
  );
  await expect(page.getByTestId("stakeholder-checklist")).toContainText(
    "Contributed",
  );
  await expectVoicePaused(page);
});

test("saved versions show section diffs and dashboard review links target the exact requirement", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByTestId("nav-sources").click();
  await page.getByTestId("load-demo-source-pack").click();
  await expect(page.getByTestId("load-demo-source-pack")).toContainText(
    "source pack loaded",
  );
  const analyzedResponse = await request.post("/api/projects/demo/actions", {
    data: { action: "RUN_READINESS", payload: {} },
  });
  expect(analyzedResponse.ok()).toBeTruthy();
  const analyzed = (await analyzedResponse.json()).data as CanonicalProject;
  for (const question of analyzed.clarificationQuestions.filter(
    (question) => question.status === "Open" || question.status === "Deferred",
  )) {
    expect(
      (
        await request.post("/api/projects/demo/actions", {
          data: {
            action: "ANSWER_CLARIFICATION",
            payload: {
              questionId: question.questionId,
              answer: demoIntakeAnswer(question),
              disposition: "Answered",
              actorId: "test-reviewer",
              actorDisplayName: "Test reviewer",
            },
          },
        })
      ).ok(),
    ).toBeTruthy();
  }
  const generatedResponse = await request.post("/api/projects/demo/actions", {
    data: { action: "GENERATE_PRD", payload: {} },
  });
  expect(generatedResponse.ok()).toBeTruthy();
  expect(
    ((await generatedResponse.json()).data as CanonicalProject).prd,
  ).not.toBeNull();
  const original = (await (await request.get("/api/projects/demo")).json())
    .data as CanonicalProject;
  const section = original.prd!.sections[0]!;
  const updatedContent = `${section.content}\n\nReviewer clarification: the pilot has an accountable operations owner.`;
  expect(
    (
      await request.post("/api/projects/demo/actions", {
        data: {
          action: "SAVE_PRD",
          payload: {
            sectionId: section.sectionId,
            content: updatedContent,
            changeReason: "Clarify pilot accountability",
          },
        },
      })
    ).ok(),
  ).toBeTruthy();
  await page.goto("/");
  const localIdentity = await declareLocalAuthor(page);
  await page.getByTestId("review-requirements").click();
  const queue = page.getByTestId("dashboard-review-queue");
  const first = queue.locator(".review-queue-list > li").first();
  const requirementId = (await first.locator("h3").innerText()).split(
    " / ",
  )[0]!;
  await first
    .getByRole("button", { name: "Open requirement & sources" })
    .click();
  await expect(
    page.locator(`[id="requirement-${requirementId}"]`),
  ).toBeFocused();
  const beforeRequirementEdit = (
    await (await request.get("/api/projects/demo")).json()
  ).data as CanonicalProject;
  const originalRequirement = beforeRequirementEdit.prd!.requirements.find(
    (requirement) => requirement.requirementId === requirementId,
  )!;
  await page.getByTestId(`edit-requirement-${requirementId}`).click();
  const requirementEditor = page.getByTestId(
    `requirement-editor-${requirementId}`,
  );
  const revisedDescription = `${originalRequirement.requirementStatement} Reviewer confirms the accountable operations owner is recorded with the case.`;
  await requirementEditor
    .getByLabel("Requirement description")
    .fill(revisedDescription);
  const requirementSaveResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/actions") &&
      response.request().postDataJSON()?.action === "SAVE_PRD",
  );
  await requirementEditor
    .getByRole("button", { name: "Save requirement", exact: true })
    .click();
  const savedRequirementResponse = await requirementSaveResponse;
  expect(savedRequirementResponse.ok()).toBeTruthy();
  expect(
    savedRequirementResponse.request().postDataJSON().payload,
  ).toMatchObject({
    actorId: localIdentity.id,
    actorDisplayName: localIdentity.name,
  });
  await expect(requirementEditor).toHaveCount(0);
  await expect(
    page.locator(`[id="requirement-${requirementId}"]`),
  ).toContainText(revisedDescription);
  const afterRequirementEdit = (
    await (await request.get("/api/projects/demo")).json()
  ).data as CanonicalProject;
  expect(afterRequirementEdit.prd!.version).not.toBe(
    beforeRequirementEdit.prd!.version,
  );
  expect(afterRequirementEdit.prd!.status).toBe("Draft");
  expect(afterRequirementEdit.prd!.approval).toBeNull();
  expect(afterRequirementEdit.prdVersions.at(-1)!.actor).toBe(
    localIdentity.name,
  );
  const editEvent = afterRequirementEdit.auditEvents.findLast(
    (event) => event.metadata.editedArtifactId === requirementId,
  );
  expect(editEvent).toMatchObject({
    actorType: "Human",
    actorId: localIdentity.id,
    relatedArtifactVersion: afterRequirementEdit.prd!.version,
    metadata: {
      editedArtifactId: requirementId,
      actorDisplayName: localIdentity.name,
    },
  });
  expect(afterRequirementEdit.auditEvents.at(-1)).toMatchObject({
    actorType: "Human",
    actorId: localIdentity.id,
    actorDisplayName: localIdentity.name,
    actorRole: localIdentity.role,
    identityKind: "local-declared",
    decision: {
      kind: "requirement-edit",
      items: [{ kind: "requirement", id: requirementId }],
    },
  });
  expect(afterRequirementEdit.approvals).toEqual(
    beforeRequirementEdit.approvals,
  );
  expect(
    afterRequirementEdit.prd!.requirements.find(
      (requirement) => requirement.requirementId === requirementId,
    ),
  ).toMatchObject({
    requirementStatement: revisedDescription,
    sourceReferences: originalRequirement.sourceReferences,
    acceptanceCriteria: originalRequirement.acceptanceCriteria,
  });
  await page.getByTestId("nav-run-history").click();
  const history = page.getByTestId("version-history");
  await expect(history).toContainText(localIdentity.name);
  const sectionEditVersion = afterRequirementEdit.prdVersions.find(
    (version) => version.changeReason === "Clarify pilot accountability",
  )!;
  await page
    .getByRole("combobox", { name: "Saved version", exact: true })
    .selectOption(sectionEditVersion.versionId);
  await expect(history).toContainText("Clarify pilot accountability");
  const change = history
    .locator(".version-change")
    .filter({ hasText: section.title })
    .first();
  await change.locator("summary").click();
  await expect(change).toContainText(section.content);
  await expect(change).toContainText(
    "Reviewer clarification: the pilot has an accountable operations owner.",
  );
  await history.locator(".version-history__snapshot > summary").click();
  await expect(history.locator(".version-history__snapshot")).toContainText(
    updatedContent,
  );
  await page.getByTestId("nav-prd-workspace").click();
  const requirementSection = afterRequirementEdit.prd!.sections.find(
    (candidate) => candidate.requirementIds.includes(requirementId),
  )!;
  await expect(
    page.locator(`[id="prd-section-${requirementSection.sectionId}"]`),
  ).toHaveClass(/prd-document-section--changed/);
});

test("switching questions clears written suggestions, and edited proposals need a human disposition while voice is paused", async ({
  page,
}) => {
  await monitorPausedVoice(page);
  const actions: Array<{ action: string; payload: Record<string, unknown> }> =
    [];
  let project = {
    metadata: {
      projectId: "demo",
      name: "Question isolation",
      product: "Onboarding",
      demoMode: true,
    },
    sources: [],
    clarificationQuestions: [
      {
        questionId: "question-a",
        question: "What business outcome should the pilot improve?",
        rationale: "Confirm the problem before selecting a feature.",
        priority: "High",
        targetRole: "Product Owner",
        purpose: "Problem challenge",
        status: "Open",
      },
      {
        questionId: "question-b",
        question: "Which users belong to the agreed release?",
        rationale: "Confirm the scope with the business owner.",
        priority: "High",
        targetRole: "Product Owner",
        purpose: "Scope",
        status: "Open",
      },
    ],
    clarificationAnswers: [] as Array<{
      answerId: string;
      questionId: string;
      response: string;
      answeredBy: string;
      disposition: string;
    }>,
    workflowRuns: [{ state: "CLARIFICATION_REQUIRED" }],
    prd: null,
    qualityReport: null,
    reviewFindings: [],
  };
  await page.route(/\/api\/projects\/demo$/, (route) =>
    route.fulfill({ json: { data: project } }),
  );
  await page.route("**/clarifications/suggest", (route) =>
    route.fulfill({
      json: {
        data: {
          suggestion:
            "Proposed improvement: reduce avoidable repeated document uploads during onboarding.",
          basis: "Proposed assumption",
          sourceReferences: [],
          humanReviewRequired: true,
        },
      },
    }),
  );
  await page.route(/\/api\/projects\/demo\/actions$/, (route) => {
    const action = route.request().postDataJSON() as {
      action: string;
      payload: Record<string, unknown>;
    };
    actions.push(action);
    project = {
      ...project,
      clarificationQuestions: project.clarificationQuestions.map((question) =>
        question.questionId === action.payload.questionId
          ? { ...question, status: "Answered" }
          : question,
      ),
      clarificationAnswers: [
        ...project.clarificationAnswers,
        {
          answerId: `answer-${actions.length}`,
          questionId: String(action.payload.questionId),
          response: String(action.payload.answer),
          answeredBy: "Business Analyst",
          disposition: String(action.payload.disposition),
        },
      ],
    };
    return route.fulfill({ json: { data: project } });
  });
  await page.goto("/");
  await page.getByTestId("nav-readiness").click();
  await page.getByTestId("answer-questions-with-ai").click();
  await expect(page.getByTestId("chat-input")).toHaveValue(
    /Proposed improvement/,
  );
  await expect(page.getByTestId("send-chat-answer")).toBeDisabled();
  await page
    .getByRole("combobox", { name: "Record this response as", exact: true })
    .selectOption("Continue with assumption");
  await expectVoicePaused(page);
  expect(actions).toEqual([]);
  await page.locator(".discovery-question-list > summary").click();
  await page
    .locator(".discovery-question-list")
    .locator("li")
    .filter({ hasText: "Which users belong to the agreed release?" })
    .getByRole("button", {
      name: "Review question",
      exact: true,
    })
    .click();
  await expect(page.locator(".agent-chat__composer")).toHaveAttribute(
    "data-question-id",
    "question-b",
  );
  await expect(page.getByTestId("chat-input")).toHaveValue("");
  await expect(
    page.locator(".agent-chat__composer .ai-draft-note"),
  ).toHaveCount(0);
  await expectVoicePaused(page);
  expect(actions).toEqual([]);
  await page
    .getByTestId("chat-input")
    .fill(
      "The confirmed release serves mobile and Web PyME applicants in the agreed pilot.",
    );
  expect(actions).toEqual([]);
  await page.getByTestId("send-chat-answer").click();
  await expect(page.locator(".agent-chat__composer")).toHaveAttribute(
    "data-question-id",
    "question-a",
  );
  expect(actions[0]?.payload).toMatchObject({
    questionId: "question-b",
    disposition: "Answered",
    answer:
      "The confirmed release serves mobile and Web PyME applicants in the agreed pilot.",
  });
  await page.getByTestId("answer-questions-with-ai").click();
  await expect(page.getByTestId("chat-input")).toHaveValue(
    /Proposed improvement/,
  );
  await page
    .getByRole("combobox", { name: "Record this response as", exact: true })
    .selectOption("Continue with assumption");
  await page
    .getByTestId("chat-input")
    .fill(
      "The Product Owner confirmed that repeated document uploads are the problem and approved this measured improvement objective.",
    );
  await expect(page.getByTestId("send-chat-answer")).toBeDisabled();
  expect(actions).toHaveLength(1);
  await page
    .getByRole("combobox", { name: "Record this response as", exact: true })
    .selectOption("Answered");
  await page.getByTestId("send-chat-answer").click();
  await expect(page.getByTestId("chat-input")).toHaveCount(0);
  expect(actions[1]?.payload).toMatchObject({
    questionId: "question-a",
    disposition: "Answered",
    answer:
      "The Product Owner confirmed that repeated document uploads are the problem and approved this measured improvement objective.",
  });
  expect(actions).toHaveLength(2);
  await expectVoicePaused(page);
});
