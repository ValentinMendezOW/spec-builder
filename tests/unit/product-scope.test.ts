import { afterEach, describe, expect, it, vi } from "vitest";

async function loadProductScope(enabled: boolean) {
  vi.resetModules();
  vi.stubEnv(
    "NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY",
    enabled ? "true" : "false",
  );

  const [scope, promptRegistry] = await Promise.all([
    import("@/lib/product-scope"),
    import("@/lib/ai/prompt-registry"),
  ]);
  return { scope, promptRegistry };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("product scope flag", () => {
  it("uses BRD labels and prompts by default", async () => {
    const { scope, promptRegistry } = await loadProductScope(false);

    expect(scope.downstreamDeliveryEnabled).toBe(false);
    expect(scope.artifactLabel).toBe("BRD");
    expect(scope.artifactSlug).toBe("brd");
    expect(scope.activeTemplateId).toBe("brd-standard-v1");
    expect(() => scope.assertDownstreamDeliveryEnabled()).toThrow(
      /active BRD scope/,
    );
    expect(scope.visibleArtifactTitle("Business onboarding PRD")).toBe(
      "Business onboarding BRD",
    );
    expect(promptRegistry.PROMPT_FILES).toMatchObject({
      authoring: "prompts/brd-authoring-evidence-v5.md",
      review: "prompts/brd-independent-review-v4.md",
      revision: "prompts/brd-targeted-revision-evidence-v3.md",
    });
    expect(promptRegistry.CONFIG_FILES.brdTemplate).toBe(
      "config/templates/brd-standard-v1.json",
    );
  });

  it("restores PRD labels and prompts for future demos", async () => {
    const { scope, promptRegistry } = await loadProductScope(true);

    expect(scope.downstreamDeliveryEnabled).toBe(true);
    expect(scope.artifactLabel).toBe("PRD");
    expect(scope.artifactSlug).toBe("prd");
    expect(scope.activeTemplateId).toBe("prd-standard-v1");
    expect(() => scope.assertDownstreamDeliveryEnabled()).not.toThrow();
    expect(scope.visibleArtifactTitle("Business onboarding PRD")).toBe(
      "Business onboarding PRD",
    );
    expect(promptRegistry.PROMPT_FILES).toMatchObject({
      authoring: "prompts/prd-authoring-evidence-v3.md",
      review: "prompts/independent-review-v2.md",
      revision: "prompts/targeted-revision-evidence-v3.md",
    });
  });
});
