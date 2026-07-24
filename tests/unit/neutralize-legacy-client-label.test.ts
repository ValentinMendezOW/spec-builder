import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import {
  neutralizeCanonicalArtifact,
  neutralizeCanonicalProjectSnapshot,
  neutralizePersistedProjectSnapshot,
  neutralizeLegacySlug,
  neutralizeLegacyText,
} from "@/lib/db/neutralize-legacy-client-label";

const retiredClientLabel = String.fromCharCode(66, 66, 86, 65);

describe("legacy client-label cleanup", () => {
  it("neutralizes common prose and slug variants", () => {
    expect(
      neutralizeLegacyText(
        `${retiredClientLabel} M\u00e9xico uses the ${retiredClientLabel} mobile app and ${retiredClientLabel}-specific controls.`,
      ),
    ).toBe(
      "the organization uses the mobile banking app and organization-specific controls.",
    );
    expect(
      neutralizeLegacySlug(`${retiredClientLabel.toLowerCase()}-pilot`),
    ).toBe("organization-pilot");
  });

  it("recomputes the canonical artifact hash after cleanup", () => {
    const result = neutralizeCanonicalArtifact(
      JSON.stringify({ owner: `${retiredClientLabel} M\u00e9xico` }),
    );
    expect(result).not.toBeNull();
    expect(result?.canonicalJson).not.toContain(retiredClientLabel);
    expect(result?.contentSha256).toBe(
      createHash("sha256")
        .update(result?.canonicalJson ?? "")
        .digest("hex"),
    );
  });

  it("leaves an already neutral artifact unchanged", () => {
    expect(
      neutralizeCanonicalArtifact(JSON.stringify({ owner: "Product team" })),
    ).toBeNull();
  });

  it("requires fresh human review when signed content is neutralized", () => {
    const neutralized = neutralizeCanonicalProjectSnapshot(
      createDemoProject(),
      true,
    );

    expect(neutralized.workflowRuns.at(-1)?.state).toBe("HUMAN_REVIEW");
    expect(neutralized.prd?.status).toBe("Human review required");
    expect(neutralized.prd?.approval).toBeNull();
    expect(
      neutralized.approvals.some((approval) => approval.artifactType === "PRD"),
    ).toBe(false);
    expect(
      neutralized.prd?.requirements.every(
        (requirement) => requirement.humanApprovalStatus === "Not approved",
      ),
    ).toBe(true);
    expect(
      neutralized.promptVersions.find(
        (prompt) => prompt.workflowStep === "authoring" && prompt.active,
      )?.version,
    ).toBe("brd-authoring-v3");
  });

  it("cleans an older snapshot without accepting it as current schema", () => {
    const legacyProject = createDemoProject();
    legacyProject.metadata.jiraProjectKey = "LEGACY-KEY";

    const result = neutralizePersistedProjectSnapshot(legacyProject, true);
    const snapshot = result.snapshot as {
      prd?: { approval?: unknown };
    };

    expect(result.state).toBe("HUMAN_REVIEW");
    expect(snapshot.prd?.approval).toBeNull();
  });
});
