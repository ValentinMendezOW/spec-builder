import { expect, test, type Page, type Route } from "@playwright/test";
import type { CanonicalProject } from "@/lib/schemas";

type ActionRequest = { action: string; payload: Record<string, unknown> };

async function savedProject(page: Page): Promise<CanonicalProject> {
  const id = new URL(page.url()).searchParams.get("project") ?? "demo";
  const response = await page.request.get(
    `/api/projects/${encodeURIComponent(id)}`,
  );
  expect(response.ok()).toBe(true);
  const envelope = await response.json();
  expect(envelope.correlationId).toBeTruthy();
  return envelope.data.project ?? envelope.data;
}

for (const language of ["en", "es"] as const) {
  test(`curated demo reaches human approval without approving or exporting in ${language}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const actions: ActionRequest[] = [];
    const nativeDialogs: string[] = [];
    page.on("dialog", async (dialog) => {
      nativeDialogs.push(dialog.type());
      await dialog.dismiss();
    });
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        new URL(request.url()).pathname.endsWith("/actions")
      )
        actions.push(request.postDataJSON() as ActionRequest);
    });

    await page.goto("/?project=demo&view=settings");
    await page.getByTestId("interface-language").selectOption(language);
    await page.getByTestId("reset-demo-topbar").click();
    const reset = page.getByTestId("demo-reset-dialog");
    await expect(reset).toBeVisible();
    await expect(reset).toContainText(
      language === "es" ? "Ejemplo de demo" : "Demo example",
    );
    expect(actions).toHaveLength(0);
    await page.getByTestId("confirm-demo-reset").click();
    await expect(reset).toHaveCount(0);
    await expect(page.getByTestId("dashboard-screen")).toBeVisible();
    await expect(page.getByTestId("workflow-notice")).toContainText(
      language === "es"
        ? "no hay borrador ni aprobación"
        : "no draft or approval",
    );
    expect(nativeDialogs).toEqual([]);
    const initial = await savedProject(page);
    expect(initial.prd).toBeNull();
    expect(initial.clarificationAnswers).toHaveLength(0);
    expect(initial.approvals).toHaveLength(0);

    const next = page.getByTestId("workflow-next-step");
    await expect(next).toContainText(
      language === "es" ? "Analizar fuentes" : "Analyze sources",
    );
    await next.click();
    await expect(page.getByTestId("readiness-screen")).toBeVisible();
    await page.getByTestId("complete-demo-discovery").click();
    const batch = page.getByTestId("clarification-batch");
    await expect(page.getByTestId("confirm-demo-discovery")).toBeEnabled();
    await expect(batch).toContainText(
      language === "es" ? "Ejemplo de demo" : "Demo example",
    );
    const checkboxes = batch.getByRole("checkbox");
    await expect(checkboxes).toHaveCount(9);
    for (const checkbox of await checkboxes.all())
      await expect(checkbox).not.toBeChecked();
    expect((await savedProject(page)).clarificationAnswers).toHaveLength(0);

    await page.getByTestId("confirm-demo-discovery").click();
    const composer = page.getByTestId("chat-input");
    await expect(composer).toHaveValue(/30/);
    await expect(composer).toHaveValue(
      language === "es" ? /Ejemplo de demo/ : /Demo example/,
    );
    const afterBatch = await savedProject(page);
    expect(afterBatch.clarificationAnswers).toHaveLength(9);
    expect(
      afterBatch.clarificationQuestions.filter(
        (question) => question.status === "Open",
      ),
    ).toHaveLength(1);
    expect(
      afterBatch.auditEvents.some(
        (event) => event.metadata.demoFixture === true,
      ),
    ).toBe(true);
    expect(
      actions.some((action) => action.action === "ANSWER_CLARIFICATION"),
    ).toBe(false);
    await expect(page.getByTestId("send-chat-answer")).toBeEnabled();
    await page.getByTestId("send-chat-answer").click();

    await expect(next).toContainText(
      language === "es" ? "Generar BRD" : "Generate BRD",
    );
    await next.click();
    await expect(next).toContainText(
      language === "es" ? "Revisar y aplicar" : "Review and apply",
    );
    const generated = await savedProject(page);
    expect(generated.prd).not.toBeNull();
    expect(generated.prd?.approval).toBeNull();
    await next.click();
    await expect(page.getByTestId("quality-review-screen")).toBeVisible();
    // The safe review opens the remaining human decision without submitting it.
    const decision = page.getByTestId("human-finding-dialog");
    await expect(decision).toBeVisible();
    await expect(decision).toContainText(
      language === "es" ? "Motivo sugerido" : "Suggested rationale",
    );
    const rationale = decision.locator("textarea");
    await expect(rationale).toBeEditable();
    const proposedRationale = await rationale.inputValue();
    expect(proposedRationale.length).toBeGreaterThan(10);
    expect(actions.some((action) => action.action === "OVERRIDE_BLOCKER")).toBe(
      false,
    );
    await page.getByTestId("save-human-finding").click();
    await expect(decision).toHaveCount(0);
    await expect(page.getByTestId("workflow-notice")).toContainText(
      language === "es"
        ? "Decisión de calidad registrada"
        : "Quality decision recorded",
    );
    expect(
      actions.find((action) => action.action === "OVERRIDE_BLOCKER")?.payload
        .rationale,
    ).toBe(proposedRationale);

    const approvalButton = page.getByTestId("workflow-next-step");
    await expect(approvalButton).toContainText(
      language === "es"
        ? "Revisar BRD para aprobar"
        : "Review BRD for approval",
    );
    await expect(approvalButton).toBeEnabled();
    await page.screenshot({
      path: `artifacts/demo-fast-${language}-ready.png`,
    });
    const beforeApproval = await savedProject(page);
    expect(beforeApproval.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    expect(beforeApproval.prd?.approval).toBeNull();
    expect(
      beforeApproval.approvals.filter(
        (approval) => approval.artifactType === "PRD",
      ),
    ).toHaveLength(0);
    expect(beforeApproval.modelUsage.every((usage) => usage.simulated)).toBe(
      true,
    );

    // Hold only the real read response. The approval action must show loading
    // while the current server version is being fetched, never submit approval.
    let releaseRead: () => void = () => {};
    const heldRead = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    const projectPath = `/api/projects/${encodeURIComponent(beforeApproval.metadata.projectId)}`;
    const holdLatest = async (route: Route) => {
      const response = await route.fetch();
      await heldRead;
      await route.fulfill({ response });
    };
    const matchesProject = (url: URL) => url.pathname === projectPath;
    await page.route(matchesProject, holdLatest);
    try {
      await approvalButton.click();
      await expect(approvalButton).toBeDisabled();
      await expect(approvalButton).toHaveAttribute("aria-busy", "true");
      await expect(page.getByTestId("approval-dialog")).toHaveCount(0);
    } finally {
      releaseRead();
    }
    const approval = page.getByTestId("approval-dialog");
    await expect(approval).toBeVisible();
    await expect(approval.getByRole("checkbox")).not.toBeChecked();
    await expect(page.getByTestId("confirm-approval")).toBeDisabled();
    await page.screenshot({
      path: `artifacts/demo-fast-${language}-approval.png`,
    });
    await page.unroute(matchesProject, holdLatest);
    expect(actions.map((action) => action.action)).toEqual([
      "RESET_DEMO",
      "RUN_READINESS",
      "ANSWER_CLARIFICATION",
      "GENERATE_PRD",
      "RUN_REVIEW",
      "APPLY_REVISION",
      "OVERRIDE_BLOCKER",
    ]);
    expect(actions.some((action) => action.action === "APPROVE_PRD")).toBe(
      false,
    );

    for (const kind of ["prd-docx", "analysis-docx", "analysis-pdf"]) {
      const response = await page.request.get(`${projectPath}/exports/${kind}`);
      expect(response.status()).toBe(403);
      expect(response.headers()["x-correlation-id"]).toBeTruthy();
    }
    expect(await savedProject(page)).toEqual(beforeApproval);
  });
}
