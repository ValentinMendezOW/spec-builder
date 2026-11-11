import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

import type { CanonicalProject } from "@/lib/schemas";
import type { WorkspaceState } from "@/lib/ux/workspace-schema";
import { demoIntakeAnswer } from "@/tests/e2e/demo-intake";

type Project = CanonicalProject & { workspace: WorkspaceState };
const reviewer = "Workspace evidence reviewer";

async function action(
  request: APIRequestContext,
  name: string,
  payload: Record<string, unknown> = {},
): Promise<Project> {
  const response = await request.post("/api/projects/demo/actions", {
    data: { action: name, payload },
  });
  expect(
    response.ok(),
    `${name} returned HTTP ${response.status()}`,
  ).toBeTruthy();
  return (await response.json()).data as Project;
}

async function savedProject(request: APIRequestContext): Promise<Project> {
  const response = await request.get("/api/projects/demo");
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data as Project;
}

async function generateDemo(request: APIRequestContext) {
  const analyzed = await action(request, "RUN_READINESS");
  for (const question of analyzed.clarificationQuestions.filter(
    (entry) => entry.status === "Open" || entry.status === "Deferred",
  )) {
    await action(request, "ANSWER_CLARIFICATION", {
      questionId: question.questionId,
      answer: demoIntakeAnswer(question),
      disposition: "Answered",
      actorId: "workspace-evidence-reviewer",
      actorDisplayName: reviewer,
    });
  }
  const project = await action(request, "GENERATE_PRD");
  expect(project.metadata.demoMode).toBe(true);
  expect(project.prd).not.toBeNull();
  expect(project.workspace.quality.status).toBe("provisional");
  return project;
}

async function openView(page: Page, view: string) {
  await page.goto(`/?project=demo&view=${view}`);
  await expect(page.getByTestId("persisted-workflow-progress")).toBeVisible();
}

function citedRequirement(project: Project) {
  const requirement = project.prd!.requirements.find(
    (entry) =>
      entry.sourceReferences.some((reference) => {
        const source = project.sources.find(
          (candidate) =>
            candidate.documentId === reference.documentId &&
            candidate.included &&
            candidate.extractionStatus === "Extracted",
        );
        const chunk = source?.chunks.find(
          (candidate) => candidate.chunkId === reference.chunkId,
        );
        return (
          chunk?.text.includes(reference.shortEvidenceSnippet) &&
          chunk.sectionHeading === reference.sectionHeading &&
          chunk.pageNumber === reference.pageNumber
        );
      }) &&
      project.prd!.sections.some((section) =>
        section.requirementIds.includes(entry.requirementId),
      ),
  )!;
  expect(requirement).toBeDefined();
  const reference = requirement.sourceReferences.find((entry) =>
    project.sources.some(
      (source) =>
        source.documentId === entry.documentId &&
        source.included &&
        source.extractionStatus === "Extracted" &&
        source.chunks.some(
          (chunk) =>
            chunk.chunkId === entry.chunkId &&
            chunk.text.includes(entry.shortEvidenceSnippet) &&
            chunk.sectionHeading === entry.sectionHeading &&
            chunk.pageNumber === entry.pageNumber,
        ),
    ),
  )!;
  const source = project.sources.find(
    (entry) => entry.documentId === reference.documentId,
  )!;
  const chunk = source.chunks.find(
    (entry) => entry.chunkId === reference.chunkId,
  )!;
  const section = project.prd!.sections.find((entry) =>
    entry.requirementIds.includes(requirement.requirementId),
  )!;
  return { requirement, reference, source, chunk, section };
}

async function expectAccessible(page: Page, selector: string) {
  const result = await new AxeBuilder({ page })
    .include(selector)
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
}

test.beforeEach(async ({ request }) => {
  await action(request, "RESET_DEMO");
});

test("persisted source passages navigate to requirements, sections, criteria and archived audit records", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const project = await generateDemo(request);
  const { requirement, reference, source, chunk, section } =
    citedRequirement(project);
  await openView(page, "traceability");
  const workspace = page.getByTestId("sources-traceability");
  await expect(workspace).toBeVisible();
  const sourceEntry = workspace.locator(
    `[id="trace-source-${source.documentId}"]`,
  );
  await sourceEntry.locator(":scope > summary").click();
  const passage = sourceEntry.locator(
    `[id="trace-chunk-${source.documentId.length}-${source.documentId}-${chunk.chunkId}"]`,
  );
  const passageSummary = passage.locator(":scope > summary");
  await passageSummary.focus();
  await passageSummary.press("Enter");
  await expect(passage).toHaveAttribute("open", "");
  await expect(passageSummary).toBeFocused();
  await expect(passageSummary).toHaveCSS("outline-style", "solid");
  expect(await passage.locator(".trace-passage__text").textContent()).toBe(
    chunk.text,
  );
  await passage
    .getByRole("button", {
      name: `${requirement.requirementId} / ${requirement.title}`,
      exact: true,
    })
    .click();
  const requirementEntry = workspace.locator(
    `[id="trace-requirement-${requirement.requirementId}"]`,
  );
  await expect(requirementEntry.locator(":scope > summary")).toBeFocused();
  const literal = requirementEntry
    .locator(".trace-evidence")
    .filter({ hasText: reference.shortEvidenceSnippet })
    .first();
  await expect(literal).toContainText("Verified literal excerpt");
  expect(await literal.locator("blockquote").textContent()).toBe(
    reference.shortEvidenceSnippet,
  );
  await requirementEntry
    .getByRole("button", { name: `BRD section: ${section.title}`, exact: true })
    .click();
  const sectionEntry = workspace.locator(
    `[id="trace-section-${section.sectionId}"]`,
  );
  await expect(sectionEntry.locator(":scope > summary")).toBeFocused();
  await sectionEntry
    .getByRole("button", { name: requirement.requirementId, exact: true })
    .click();
  await requirementEntry
    .getByRole("button", { name: "Requirement traceability", exact: true })
    .click();
  const criterion = workspace.locator(
    '[id="trace-criterion-requirement-traceability"]',
  );
  await expect(criterion.locator(":scope > summary")).toBeFocused();
  await criterion
    .getByRole("button", {
      name: `${requirement.requirementId} / ${requirement.title}`,
      exact: true,
    })
    .click();
  await expect(requirementEntry.locator(":scope > summary")).toBeFocused();
  await literal
    .getByRole("button", { name: "Read the exact source passage" })
    .click();
  await expect(passageSummary).toBeFocused();
  expect(await passage.locator("mark").textContent()).toBe(
    reference.shortEvidenceSnippet,
  );

  await workspace
    .getByRole("button", { name: "Audit trail", exact: true })
    .click();
  const audit = page.getByTestId("traceability-audit");
  await expect(audit).toHaveAttribute("open", "");
  await expect(audit.locator(".trace-audit-list")).toContainText(reviewer);
  await expect(audit.locator(".trace-audit-list")).toContainText(
    `v${project.prd!.version}`,
  );
  expect((await savedProject(request)).approvals).toEqual(project.approvals);

  const versionId = project.prdVersions.at(-1)!.versionId;
  await action(request, "START_NEW_VERSION", {
    reason:
      "Partner evidence review starts a new draft while preserving the previous source context.",
    actorDisplayName: reviewer,
  });
  await page.reload();
  await expect(workspace).toBeVisible();
  await page.getByTestId("traceability-version").selectOption(versionId);
  await expect(page.getByTestId("traceability-context")).toContainText(
    "Historical view",
  );
  const historicalRequirement = workspace.locator(
    `[id="trace-requirement-${requirement.requirementId}"]`,
  );
  await workspace.getByRole("button", { name: /^Requirements \(/ }).click();
  await historicalRequirement.locator(":scope > summary").click();
  await expect(historicalRequirement).toContainText(
    reference.shortEvidenceSnippet,
  );
  await expect(historicalRequirement).toContainText("Verified literal excerpt");
  await expect(
    historicalRequirement.getByRole("button", {
      name: "Review this requirement in the draft",
    }),
  ).toHaveCount(0);
  const current = await savedProject(request);
  expect(current.prd).toBeNull();
  expect(current.intakeArchives.at(-1)!.versionId).toBe(versionId);
  expect(current.intakeArchives.at(-1)!.sources).toEqual(project.sources);
});

test("quality recommendations and persisted language retain evidence, human gates and accessible desktop/mobile controls", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const generated = await generateDemo(request);
  await openView(page, "dashboard");
  const progress = page.getByTestId("persisted-workflow-progress");
  await page.getByTestId("workflow-gaps").locator(":scope > summary").click();
  await expect(progress.locator('[aria-current="page"]')).toContainText(
    "Quality review",
  );
  await expect(progress).toHaveAttribute("data-current-stage", "quality");
  await expect(
    progress.locator(".workflow-progress-summary__counts"),
  ).toContainText(
    `${generated.workspace.documentCompleteness.completed}/${generated.workspace.documentCompleteness.total}`,
  );
  await expect(
    progress.locator(".workflow-progress-summary__counts"),
  ).toContainText(
    `${generated.workspace.requirementCompleteness.completed}/${generated.workspace.requirementCompleteness.total}`,
  );
  const quality = page.getByTestId("workspace-quality-actions");
  await expect(quality.getByTestId("workspace-quality-status")).toHaveText(
    "Provisional checks",
  );
  await expect(quality.getByTestId("workspace-quality-action")).toHaveCount(
    generated.workspace.quality.actions.length,
  );
  expect(generated.workspace.quality.actions.length).toBeGreaterThan(0);
  expect(generated.workspace.quality.actions.length).toBeLessThanOrEqual(3);
  const firstAction = generated.workspace.quality.actions[0]!;
  await quality
    .getByTestId("workspace-quality-action")
    .first()
    .getByRole("button")
    .click();
  const targetViews = {
    source: "sources-screen",
    requirement: "prd-workspace-screen",
    section: "prd-workspace-screen",
    question: "readiness-screen",
    stakeholder: "readiness-screen",
    quality: "quality-review-screen",
    finding: "quality-review-screen",
  };
  await expect(
    page.getByTestId(targetViews[firstAction.target.kind]),
  ).toBeVisible();
  if (firstAction.target.id && firstAction.target.kind === "requirement")
    await expect(
      page.locator(`[id="requirement-${firstAction.target.id}"]`),
    ).toBeVisible();
  if (firstAction.target.id && firstAction.target.kind === "finding")
    await expect(
      page.getByTestId(`review-finding-${firstAction.target.id}`),
    ).toBeVisible();
  // Navigation and progress must not resolve anything or sign off the draft.
  const navigated = await savedProject(request);
  expect(navigated.prd).toEqual(generated.prd);
  expect(navigated.clarificationAnswers).toEqual(
    generated.clarificationAnswers,
  );
  expect(navigated.approvals).toEqual(generated.approvals);
  expect(
    (await request.get("/api/projects/demo/exports/prd-docx")).status(),
  ).toBe(403);

  await page.getByTestId("nav-quality-review").click();
  await page.getByTestId("workspace-reassess-quality").click();
  await expect(page.getByTestId("workspace-quality-status")).toHaveText(
    "Formal review recorded",
  );
  const reviewed = await savedProject(request);
  expect(reviewed.workspace.quality.status).toBe("reviewed");
  expect(reviewed.approvals).toEqual(generated.approvals);
  expect(reviewed.modelUsage.every((usage) => usage.simulated)).toBe(true);
  expect(
    (await request.get("/api/projects/demo/exports/prd-docx")).status(),
  ).toBe(403);
  const openFindings = reviewed.reviewFindings.filter(
    (finding) => finding.status === "Open",
  );
  expect(openFindings.some((finding) => finding.severity === "High")).toBe(
    true,
  );
  const filteredTarget =
    openFindings.find((finding) => finding.severity === "Critical") ??
    openFindings.find((finding) => finding.severity !== "High");
  expect(filteredTarget).toBeDefined();
  await page
    .getByRole("combobox", { name: "Filter findings by severity" })
    .selectOption("High");
  const targetedFinding = page.getByTestId(
    `review-finding-${filteredTarget!.findingId}`,
  );
  await expect(targetedFinding).toHaveCount(0);
  const targetActionIndex = reviewed.workspace.quality.actions.findIndex(
    (entry) =>
      entry.target.kind === "finding" &&
      entry.target.id === filteredTarget!.findingId,
  );
  expect(targetActionIndex).toBeGreaterThanOrEqual(0);
  await page
    .getByTestId("workspace-quality-action")
    .nth(targetActionIndex)
    .getByRole("button", {
      name: "Open affected item and resolution flow",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Filter findings by severity" }),
  ).toHaveValue("All severities");
  await expect(targetedFinding).toBeVisible();
  await expect(targetedFinding).toBeFocused();
  await page
    .getByTestId("workspace-quality-explanation")
    .locator(":scope > summary")
    .click();
  await expect(page.getByTestId("workspace-quality-explanation")).toContainText(
    "Each included ratio has equal weight",
  );
  await expectAccessible(page, ".workspace-quality-actions");
  await mkdir("output/playwright", { recursive: true });
  await page.screenshot({
    path: "output/playwright/workspace-quality-desktop.png",
    fullPage: true,
  });

  const beforeLanguage = await savedProject(request);
  const { requirement, reference } = citedRequirement(beforeLanguage);
  await page.getByTestId("interface-language").selectOption("es");
  await expect(page.getByTestId("workspace-quality-status")).toHaveText(
    "Revisión formal registrada",
  );
  await page.getByTestId("nav-traceability").click();
  await expect(
    page.getByRole("heading", { name: "Fuentes y trazabilidad", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("interface-language")).toHaveValue("es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(
    page.getByRole("heading", { name: "Fuentes y trazabilidad", exact: true }),
  ).toBeVisible();
  const workspace = page.getByTestId("sources-traceability");
  await workspace.getByRole("button", { name: /^Requisitos \(/ }).click();
  const requirementEntry = workspace.locator(
    `[id="trace-requirement-${requirement.requirementId}"]`,
  );
  await requirementEntry.locator(":scope > summary").click();
  await expect(requirementEntry).toContainText(
    requirement.requirementStatement,
  );
  const literal = requirementEntry
    .locator(".trace-evidence")
    .filter({ hasText: reference.shortEvidenceSnippet })
    .first();
  expect(await literal.locator("blockquote").textContent()).toBe(
    reference.shortEvidenceSnippet,
  );
  await expect(literal).toContainText("Extracto literal verificado");
  await expectAccessible(page, ".traceability-workspace");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(workspace).toBeVisible();
  expect(
    await workspace.evaluate(
      (element) => element.scrollWidth <= element.clientWidth + 1,
    ),
  ).toBe(true);
  await expectAccessible(page, ".traceability-workspace");
  await page.screenshot({
    path: "output/playwright/workspace-traceability-mobile-es.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Abrir navegación", exact: true })
    .click();
  await page.getByTestId("nav-quality-review").click();
  await expect(page.getByTestId("quality-review-screen")).toBeVisible();
  await expect(page.getByTestId("workspace-quality-status")).toHaveText(
    "Revisión formal registrada",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const findingChips = page.locator(".finding-card .status-chip");
  expect(await findingChips.count()).toBeGreaterThan(0);
  expect(
    await findingChips.evaluateAll((chips) =>
      chips.every(
        (chip) => chip.getBoundingClientRect().right <= window.innerWidth,
      ),
    ),
  ).toBe(true);
  await expectAccessible(page, ".workspace-quality-actions, .findings-section");
  await page.getByTestId("interface-language").selectOption("en");
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page.getByTestId("nav-traceability").click();
  await expect(
    page.getByRole("heading", { name: "Sources & Traceability", exact: true }),
  ).toBeVisible();
  expect(await savedProject(request)).toEqual(beforeLanguage);
  expect(beforeLanguage.metadata.outputLanguage).toBe(
    generated.metadata.outputLanguage,
  );
});
