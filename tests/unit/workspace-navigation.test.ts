import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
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
        onExport: () => {},
        project,
      }),
    );
    expect(html).toMatch(
      /aria-current="page"[^>]*data-testid="workspace-stage-approval"/,
    );
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain(`data-current-stage="${before.currentStage}"`);
    expect(html).toContain("Bloqueadas hasta aprobar la versión exacta");
    expect(workspace).toEqual(before);
  });
});
