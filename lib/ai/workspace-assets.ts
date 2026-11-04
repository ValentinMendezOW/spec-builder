import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  PromptVersionSchema,
  type CanonicalProject,
  type PromptVersion,
} from "@/lib/schemas";
import type { ModelWorkflowStep } from "@/lib/ai/provider";

// Literal filesystem reads keep Next's file tracing restricted to reviewed assets.
// Neither persisted source data nor model output can select arbitrary files.
export async function readWorkspaceAsset(
  relativePath: string,
): Promise<string> {
  switch (relativePath) {
    case "prompts/readiness-v6.md":
      return readFile(
        path.join(process.cwd(), "prompts/readiness-v6.md"),
        "utf8",
      );
    case "prompts/brd-authoring-evidence-v7.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-authoring-evidence-v7.md"),
        "utf8",
      );
    case "prompts/brd-independent-review-v6.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-independent-review-v6.md"),
        "utf8",
      );
    case "prompts/brd-targeted-revision-evidence-v6.md":
      return readFile(
        path.join(
          process.cwd(),
          "prompts/brd-targeted-revision-evidence-v6.md",
        ),
        "utf8",
      );
    case "prompts/prd-authoring-evidence-v4.md":
      return readFile(
        path.join(process.cwd(), "prompts/prd-authoring-evidence-v4.md"),
        "utf8",
      );
    case "prompts/independent-review-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/independent-review-v3.md"),
        "utf8",
      );
    case "prompts/targeted-revision-evidence-v4.md":
      return readFile(
        path.join(process.cwd(), "prompts/targeted-revision-evidence-v4.md"),
        "utf8",
      );
    case "prompts/clarification-suggestion-v5.md":
      return readFile(
        path.join(process.cwd(), "prompts/clarification-suggestion-v5.md"),
        "utf8",
      );
    case "prompts/clarification-batch-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/clarification-batch-v3.md"),
        "utf8",
      );
    case "prompts/intake-consistency-v5.md":
      return readFile(
        path.join(process.cwd(), "prompts/intake-consistency-v5.md"),
        "utf8",
      );
    case "prompts/readiness-semantic-repair-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/readiness-semantic-repair-v3.md"),
        "utf8",
      );

    case "prompts/brd-independent-review-v5.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-independent-review-v5.md"),
        "utf8",
      );
    case "prompts/brd-independent-review-v4.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-independent-review-v4.md"),
        "utf8",
      );
    case "prompts/independent-review-v2.md":
      return readFile(
        path.join(process.cwd(), "prompts/independent-review-v2.md"),
        "utf8",
      );
    case "prompts/brd-authoring-evidence-v6.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-authoring-evidence-v6.md"),
        "utf8",
      );
    case "prompts/brd-authoring-evidence-v5.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-authoring-evidence-v5.md"),
        "utf8",
      );
    case "prompts/prd-authoring-evidence-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/prd-authoring-evidence-v3.md"),
        "utf8",
      );
    case "prompts/brd-targeted-revision-evidence-v5.md":
      return readFile(
        path.join(
          process.cwd(),
          "prompts/brd-targeted-revision-evidence-v5.md",
        ),
        "utf8",
      );
    case "prompts/brd-targeted-revision-evidence-v4.md":
      return readFile(
        path.join(
          process.cwd(),
          "prompts/brd-targeted-revision-evidence-v4.md",
        ),
        "utf8",
      );
    case "prompts/brd-targeted-revision-evidence-v3.md":
      return readFile(
        path.join(
          process.cwd(),
          "prompts/brd-targeted-revision-evidence-v3.md",
        ),
        "utf8",
      );
    case "prompts/targeted-revision-evidence-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/targeted-revision-evidence-v3.md"),
        "utf8",
      );
    case "prompts/brd-authoring-evidence-v4.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-authoring-evidence-v4.md"),
        "utf8",
      );
    case "prompts/prd-authoring-evidence-v2.md":
      return readFile(
        path.join(process.cwd(), "prompts/prd-authoring-evidence-v2.md"),
        "utf8",
      );
    case "prompts/brd-targeted-revision-evidence-v2.md":
      return readFile(
        path.join(
          process.cwd(),
          "prompts/brd-targeted-revision-evidence-v2.md",
        ),
        "utf8",
      );
    case "prompts/targeted-revision-evidence-v2.md":
      return readFile(
        path.join(process.cwd(), "prompts/targeted-revision-evidence-v2.md"),
        "utf8",
      );
    case "prompts/readiness-v5.md":
      return readFile(
        path.join(process.cwd(), "prompts/readiness-v5.md"),
        "utf8",
      );
    case "prompts/readiness-v4.md":
      return readFile(
        path.join(process.cwd(), "prompts/readiness-v4.md"),
        "utf8",
      );
    case "prompts/readiness-semantic-repair-v1.md":
      return readFile(
        path.join(process.cwd(), "prompts/readiness-semantic-repair-v1.md"),
        "utf8",
      );
    case "prompts/readiness-semantic-repair-v2.md":
      return readFile(
        path.join(process.cwd(), "prompts/readiness-semantic-repair-v2.md"),
        "utf8",
      );
    case "prompts/brd-authoring-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-authoring-v3.md"),
        "utf8",
      );
    case "prompts/prd-authoring-v1.md":
      return readFile(
        path.join(process.cwd(), "prompts/prd-authoring-v1.md"),
        "utf8",
      );
    case "prompts/brd-independent-review-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-independent-review-v3.md"),
        "utf8",
      );
    case "prompts/independent-review-v1.md":
      return readFile(
        path.join(process.cwd(), "prompts/independent-review-v1.md"),
        "utf8",
      );
    case "prompts/brd-targeted-revision-v1.md":
      return readFile(
        path.join(process.cwd(), "prompts/brd-targeted-revision-v1.md"),
        "utf8",
      );
    case "prompts/targeted-revision-v1.md":
      return readFile(
        path.join(process.cwd(), "prompts/targeted-revision-v1.md"),
        "utf8",
      );
    case "prompts/jira-backlog-v1.md":
      return readFile(
        path.join(process.cwd(), "prompts/jira-backlog-v1.md"),
        "utf8",
      );
    case "prompts/clarification-suggestion-v2.md":
      return readFile(
        path.join(process.cwd(), "prompts/clarification-suggestion-v2.md"),
        "utf8",
      );
    case "prompts/clarification-suggestion-v4.md":
      return readFile(
        path.join(process.cwd(), "prompts/clarification-suggestion-v4.md"),
        "utf8",
      );
    case "prompts/clarification-suggestion-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/clarification-suggestion-v3.md"),
        "utf8",
      );
    case "prompts/clarification-batch-v2.md":
      return readFile(
        path.join(process.cwd(), "prompts/clarification-batch-v2.md"),
        "utf8",
      );
    case "prompts/clarification-batch-v1.md":
      return readFile(
        path.join(process.cwd(), "prompts/clarification-batch-v1.md"),
        "utf8",
      );
    case "prompts/intake-consistency-v1.md":
      return readFile(
        path.join(process.cwd(), "prompts/intake-consistency-v1.md"),
        "utf8",
      );
    case "prompts/intake-consistency-v2.md":
      return readFile(
        path.join(process.cwd(), "prompts/intake-consistency-v2.md"),
        "utf8",
      );
    case "prompts/intake-consistency-v4.md":
      return readFile(
        path.join(process.cwd(), "prompts/intake-consistency-v4.md"),
        "utf8",
      );
    case "prompts/intake-consistency-v3.md":
      return readFile(
        path.join(process.cwd(), "prompts/intake-consistency-v3.md"),
        "utf8",
      );
    case "config/templates/brd-standard-v1.json":
      return readFile(
        path.join(process.cwd(), "config/templates/brd-standard-v1.json"),
        "utf8",
      );
    case "config/templates/prd-standard-v1.json":
      return readFile(
        path.join(process.cwd(), "config/templates/prd-standard-v1.json"),
        "utf8",
      );
    case "config/technology-profiles/generic-banking-web-application-v1.json":
      return readFile(
        path.join(
          process.cwd(),
          "config/technology-profiles/generic-banking-web-application-v1.json",
        ),
        "utf8",
      );
    case "config/technology-profiles/generic-api-and-microservice-v1.json":
      return readFile(
        path.join(
          process.cwd(),
          "config/technology-profiles/generic-api-and-microservice-v1.json",
        ),
        "utf8",
      );
    case "config/jira/jira-field-mapping-example.json":
      return readFile(
        path.join(process.cwd(), "config/jira/jira-field-mapping-example.json"),
        "utf8",
      );
    case "config/model-pricing/model-pricing-v1.json":
      return readFile(
        path.join(process.cwd(), "config/model-pricing/model-pricing-v1.json"),
        "utf8",
      );
    default:
      throw Object.assign(
        new Error("The requested model asset is not configured."),
        { code: "CONFIGURATION_ERROR" },
      );
  }
}

export async function loadWorkspacePrompt(
  project: CanonicalProject,
  relativePath: string,
  workflowStep: ModelWorkflowStep,
): Promise<{ content: string; record: PromptVersion }> {
  if (!relativePath.startsWith("prompts/"))
    throw Object.assign(new Error("A versioned model prompt is required."), {
      code: "CONFIGURATION_ERROR",
    });
  const content = await readWorkspaceAsset(relativePath);
  const checksum = createHash("sha256").update(content).digest("hex");
  const existing = project.promptVersions.find(
    (record) =>
      record.active &&
      record.path === relativePath &&
      record.workflowStep === workflowStep,
  );
  if (existing && existing.checksum !== checksum)
    throw Object.assign(
      new Error(
        "The configured prompt differs from its recorded checksum. Publish a new prompt version before calling the model.",
      ),
      { code: "CONFIGURATION_ERROR" },
    );
  if (existing) return { content, record: existing };
  const version = path.basename(relativePath, ".md");
  const record = PromptVersionSchema.parse({
    promptId: `prompt-${version}`,
    workflowStep,
    version,
    path: relativePath,
    checksum,
    active: true,
  });
  project.promptVersions.push(record);
  return { content, record };
}
