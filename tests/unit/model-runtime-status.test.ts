import { describe, expect, it } from "vitest";
import { modelRuntimeStatus } from "@/lib/ai/runtime-status";

describe("public model-runtime capabilities", () => {
  it.each([undefined, "false", "FALSE", "1", ""])(
    "never permits demo shortcuts for DEMO_MODE=%s",
    (mode) => {
      expect(modelRuntimeStatus({ DEMO_MODE: mode }).demoShortcutsEnabled).toBe(
        false,
      );
    },
  );
  it("permits demo shortcuts only for an explicit server true", () => {
    expect(modelRuntimeStatus({ DEMO_MODE: "true" })).toEqual({
      demoShortcutsEnabled: true,
      liveModelMissingKey: false,
    });
  });
  it.each([undefined, "", "   "])(
    "warns when live mode has no usable key (%s)",
    (key) => {
      expect(
        modelRuntimeStatus({ DEMO_MODE: "false", OPENAI_API_KEY: key }),
      ).toEqual({ demoShortcutsEnabled: false, liveModelMissingKey: true });
    },
  );
  it("reports capability without exposing credentials", () => {
    expect(
      modelRuntimeStatus({
        DEMO_MODE: "false",
        OPENAI_API_KEY: "test-secret-not-real",
      }),
    ).toEqual({ demoShortcutsEnabled: false, liveModelMissingKey: false });
  });
});
