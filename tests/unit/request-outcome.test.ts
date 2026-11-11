import { describe, expect, it } from "vitest";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import {
  isRecordedMutation,
  mutationFingerprint,
  recordActionDecision,
} from "@/lib/workflow/action-decisions";

describe("recorded request outcomes", () => {
  it("replays a failed model request as a failure, not a successful project response", () => {
    const before = createDemoStarterProject();
    const fingerprint = mutationFingerprint("analyze-readiness", {});
    const project = recordActionDecision(
      before,
      before,
      "analyze-readiness",
      {},
      "failed-request-123",
      undefined,
      fingerprint,
    );
    project.auditEvents.at(-1)!.metadata.requestOutcome = "failed";
    expect(() =>
      isRecordedMutation(
        project,
        "failed-request-123",
        fingerprint,
        "analyze-readiness",
      ),
    ).toThrow(/previous model attempt failed/);
    try {
      isRecordedMutation(
        project,
        "failed-request-123",
        fingerprint,
        "analyze-readiness",
      );
    } catch (error) {
      expect(error).toMatchObject({ code: "EXTERNAL_SERVICE_ERROR" });
    }
    expect(
      isRecordedMutation(
        project,
        "new-request-456",
        fingerprint,
        "analyze-readiness",
      ),
    ).toBe(false);
    expect(
      isRecordedMutation(
        project,
        "failed-request-123",
        fingerprint,
        "run-review",
      ),
    ).toBe(false);
  });
});
