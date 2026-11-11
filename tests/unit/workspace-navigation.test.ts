import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import { projectWorkspace } from "@/lib/ux/workspace";
import {
  workspaceStageDestination,
  workspaceStageSelection,
} from "@/lib/ux/workspace-navigation";

describe("workspace stage navigation", () => {
  it("distinguishes quality and approval while they share the same destination", () => {
    expect(workspaceStageDestination("quality", true)).toBe("quality-review");
    expect(workspaceStageDestination("approval", true)).toBe("quality-review");
    expect(
      workspaceStageSelection("quality-review", "discovery", "approval"),
    ).toBe("approval");
    expect(
      workspaceStageSelection("quality-review", "approval", "quality"),
    ).toBe("quality");
    expect(workspaceStageSelection("quality-review", "export", null)).toBe(
      "quality",
    );
  });
  it("can select drafting prerequisites without advancing the real workflow", () => {
    expect(workspaceStageDestination("drafting", false)).toBe("readiness");
    expect(workspaceStageSelection("readiness", "discovery", "drafting")).toBe(
      "drafting",
    );
    expect(workspaceStageSelection("readiness", "drafting", null)).toBe(
      "discovery",
    );
  });
  it("ignores invalid and unrelated URL hints and follows the viewed content", () => {
    expect(workspaceStageSelection("exports", "discovery", "approval")).toBe(
      "export",
    );
    expect(workspaceStageSelection("readiness", "export", "unrecognized")).toBe(
      "discovery",
    );
    expect(workspaceStageSelection("prd-workspace", "quality", null)).toBe(
      "drafting",
    );
    expect(workspaceStageSelection("sources", "quality", "approval")).toBe(
      "discovery",
    );
    expect(workspaceStageSelection("dashboard", "quality", null)).toBe(
      "quality",
    );
  });
  it("renders the selected navigation independently of unchanged progress and export blockers", () => {
    const project = createDemoProject();
    const workspace = projectWorkspace(project);
    const before = structuredClone(workspace);
    const html = renderToStaticMarkup(
      createElement(WorkflowProgress, {
        workspace,
        selectedStage: "approval",
        language: "es",
        onNavigate: () => {},
        onStage: () => {},
        action: null,
        project,
      }),
    );
    expect(html).toMatch(
      /aria-current="page"[^>]*data-testid="workspace-stage-approval"/,
    );
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain(`data-current-stage="${before.currentStage}"`);
    expect(html).toContain("Bloqueadas hasta aprobar la versión exacta");
    expect(html).toContain('value="2"');
    expect(html).toContain("Paso 3 de 5 / Revisión de calidad");
    expect(html.match(/<progress/g)).toHaveLength(1);
    expect(html).toContain('<details data-testid="workflow-gaps">');
    expect(html).not.toContain("workflow-journey");
    expect(workspace).toEqual(before);
  });
  it("keeps completed-stage progress stable while an operation runs or fails", () => {
    const project = createDemoProject();
    const workspace = projectWorkspace(project);
    const render = (busy: boolean) =>
      renderToStaticMarkup(
        createElement(WorkflowProgress, {
          workspace,
          selectedStage: "quality",
          language: "en",
          action: null,
          onNavigate: () => {},
          onStage: () => {},
          project,
          busy,
        }),
      );
    const running = render(true);
    expect(running).toContain("Operation in progress.");
    expect(running).toContain('value="2"');
    project.workflowRuns.at(-1)!.state = "FAILED";
    const failed = render(false);
    expect(failed).toContain(
      "The operation stopped. Your saved work is preserved.",
    );
    expect(failed).toContain('value="2"');
  });
  it.each([
    [1, "1 pending item before drafting.", "1 pendiente antes de redactar."],
    [2, "2 pending items before drafting.", "2 pendientes antes de redactar."],
  ] as const)(
    "uses singular and plural blocker copy for %i items",
    (count, en, es) => {
      const project = createDemoStarterProject();
      project.sources = [];
      const workspace = projectWorkspace(project);
      workspace.draftPrerequisites = workspace.draftPrerequisites.slice(
        0,
        count,
      );
      for (const language of ["en", "es"] as const) {
        const html = renderToStaticMarkup(
          createElement(WorkflowProgress, {
            workspace,
            selectedStage: "discovery",
            language,
            action: null,
            onNavigate: () => {},
            onStage: () => {},
            project,
          }),
        );
        expect(html).toContain(language === "en" ? en : es);
        expect(html).toContain('class="button button--quiet"');
      }
    },
  );
});
