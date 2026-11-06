import { describe, expect, it } from "vitest";
import { sdlcWorkspaceDestination } from "@/lib/ux/sdlc-navigation";
import { interfaceText } from "@/lib/ux/interface-copy";
import { workspaceStageSelection } from "@/lib/ux/workspace-navigation";

describe("SDLC process reference navigation", () => {
  it("links only to existing workspace views and leaves drafting prerequisites in place", () => {
    expect(sdlcWorkspaceDestination("setup", false)).toBe("project-setup");
    expect(sdlcWorkspaceDestination("sources", false)).toBe("sources");
    expect(sdlcWorkspaceDestination("readiness", false)).toBe("readiness");
    expect(sdlcWorkspaceDestination("discovery", true)).toBe("readiness");
    expect(sdlcWorkspaceDestination("draft", false)).toBe("readiness");
    expect(sdlcWorkspaceDestination("draft", true)).toBe("prd-workspace");
    expect(sdlcWorkspaceDestination("quality", true)).toBe("quality-review");
    expect(sdlcWorkspaceDestination("exports", false)).toBe("exports");
    for (const unknown of ["approve", "GENERATE_PRD", "https://example.com"])
      expect(sdlcWorkspaceDestination(unknown, true)).toBeNull();
  });

  it("translates the sidebar label without changing workflow selection", () => {
    expect(interfaceText("en", "SDLC process")).toBe("SDLC process");
    expect(interfaceText("es", "SDLC process")).toBe("Proceso SDLC");
    expect(interfaceText("en", "SDLC process")).toBe("SDLC process");
    expect(workspaceStageSelection("sdlc", "discovery", null)).toBe(
      "discovery",
    );
    expect(workspaceStageSelection("sdlc", "approval", null)).toBe("approval");
  });
});
