import { createHash } from "node:crypto";
import {
  CanonicalProjectSchema,
  type CanonicalProject,
  type PRDDocument,
} from "@/lib/schemas";

const retiredClientLabels = [
  String.fromCharCode(66, 66, 86, 65),
  String.fromCharCode(66, 98, 118, 97),
  String.fromCharCode(98, 98, 118, 97),
] as const;

const brdPromptUpgrades = [
  {
    workflowStep: "authoring",
    promptId: "prompt-brd-authoring-v3",
    version: "brd-authoring-v3",
    path: "prompts/brd-authoring-v3.md",
    checksum:
      "fda320f9f871c58f67a23825c8b277c2110c58b5ec995084384f0fb26ec5d048",
  },
  {
    workflowStep: "review",
    promptId: "prompt-brd-independent-review-v3",
    version: "brd-independent-review-v3",
    path: "prompts/brd-independent-review-v3.md",
    checksum:
      "299f3a3808473c76b241dccfd737404039ac22449567bd5c740a8f6e33bd6d1c",
  },
] as const;

function replaceClientLabel(value: string, replacement: string): string {
  return retiredClientLabels.reduce(
    (result, label) => result.replaceAll(label, replacement),
    value,
  );
}

export function neutralizeLegacyText(value: string): string {
  let result = value;
  for (const label of retiredClientLabels) {
    result = result
      .replaceAll(`${label} mobile app`, "mobile banking app")
      .replaceAll(`${label}-specific`, "organization-specific")
      .replaceAll(`canonical ${label} party key`, "canonical party key")
      .replaceAll(`${label} M\u00e9xico`, "the organization")
      .replaceAll(`${label} M\u00c3\u00a9xico`, "the organization")
      .replaceAll(`${label} Mexico`, "the organization");
  }
  return replaceClientLabel(result, "the organization");
}

export function neutralizeLegacySlug(value: string): string {
  return replaceClientLabel(value, "organization");
}

export function neutralizeCanonicalArtifact(
  canonicalJson: string,
): { canonicalJson: string; contentSha256: string } | null {
  const neutralized = neutralizeLegacyText(canonicalJson);
  if (neutralized === canonicalJson) return null;

  const canonical = JSON.stringify(JSON.parse(neutralized));
  return {
    canonicalJson: canonical,
    contentSha256: createHash("sha256").update(canonical).digest("hex"),
  };
}

function requireHumanReview(prd: PRDDocument): void {
  prd.approval = null;
  prd.status = "Human review required";
  prd.version = prd.version.replace(/-approved$/, "");
  for (const section of prd.sections) {
    if (section.status === "Approved") section.status = "Complete";
  }
  for (const requirement of prd.requirements) {
    requirement.humanApprovalStatus = "Not approved";
  }
}

function upgradeBrdPrompts(project: CanonicalProject): void {
  for (const upgrade of brdPromptUpgrades) {
    const usesBrdPrompt = project.promptVersions.some(
      (prompt) =>
        prompt.workflowStep === upgrade.workflowStep &&
        prompt.path.startsWith("prompts/brd-"),
    );
    if (!usesBrdPrompt) continue;

    for (const prompt of project.promptVersions) {
      if (prompt.workflowStep === upgrade.workflowStep) prompt.active = false;
    }
    const current = project.promptVersions.find(
      (prompt) => prompt.promptId === upgrade.promptId,
    );
    if (current) {
      Object.assign(current, upgrade, { active: true });
    } else {
      project.promptVersions.push({ ...upgrade, active: true });
    }
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function records(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value)
    ? value.flatMap((item) => {
        const itemRecord = record(item);
        return itemRecord ? [itemRecord] : [];
      })
    : [];
}

function requireLegacyHumanReview(value: unknown): void {
  const prd = record(value);
  if (!prd) return;
  prd.approval = null;
  prd.status = "Human review required";
  if (typeof prd.version === "string") {
    prd.version = prd.version.replace(/-approved$/, "");
  }
  for (const section of records(prd.sections)) {
    if (section.status === "Approved") section.status = "Complete";
  }
  for (const requirement of records(prd.requirements)) {
    requirement.humanApprovalStatus = "Not approved";
  }
}

function upgradeLegacyBrdPrompts(project: Record<string, unknown>): void {
  const prompts = records(project.promptVersions);
  for (const upgrade of brdPromptUpgrades) {
    const usesBrdPrompt = prompts.some(
      (prompt) =>
        prompt.workflowStep === upgrade.workflowStep &&
        typeof prompt.path === "string" &&
        prompt.path.startsWith("prompts/brd-"),
    );
    if (!usesBrdPrompt) continue;

    for (const prompt of prompts) {
      if (prompt.workflowStep === upgrade.workflowStep) prompt.active = false;
    }
    const current = prompts.find(
      (prompt) => prompt.promptId === upgrade.promptId,
    );
    if (current) {
      Object.assign(current, upgrade, { active: true });
    } else if (Array.isArray(project.promptVersions)) {
      project.promptVersions.push({ ...upgrade, active: true });
    }
  }
}

function invalidateLegacyApproval(project: Record<string, unknown>): void {
  if (Array.isArray(project.approvals)) {
    project.approvals = project.approvals.filter(
      (approval) => record(approval)?.artifactType !== "PRD",
    );
  }
  requireLegacyHumanReview(project.prd);
  for (const version of records(project.prdVersions)) {
    requireLegacyHumanReview(version.snapshot);
  }
  for (const item of records(project.jiraWorkItems)) {
    item.humanApprovalStatus = "Not approved";
    item.publicationStatus = "Not published";
  }
  const latestRun = records(project.workflowRuns).at(-1);
  if (latestRun) {
    latestRun.state = "HUMAN_REVIEW";
    latestRun.completedAt = null;
  }
}

export function neutralizePersistedProjectSnapshot(
  snapshot: unknown,
  invalidateApproval: boolean,
): { snapshot: unknown; state: string | undefined; runId: string | undefined } {
  const neutralized = JSON.parse(
    neutralizeLegacyText(JSON.stringify(snapshot)),
  ) as unknown;
  const canonical = CanonicalProjectSchema.safeParse(neutralized);
  if (canonical.success) {
    const project = canonical.data;
    upgradeBrdPrompts(project);
    if (invalidateApproval) {
      project.approvals = project.approvals.filter(
        (approval) => approval.artifactType !== "PRD",
      );
      if (project.prd) requireHumanReview(project.prd);
      for (const version of project.prdVersions) {
        requireHumanReview(version.snapshot);
      }
      for (const item of project.jiraWorkItems) {
        item.humanApprovalStatus = "Not approved";
        item.publicationStatus = "Not published";
      }
      const latestRun = project.workflowRuns.at(-1);
      if (latestRun) {
        latestRun.state = "HUMAN_REVIEW";
        latestRun.completedAt = null;
      }
    }
    const latestRun = project.workflowRuns.at(-1);
    return {
      snapshot: CanonicalProjectSchema.parse(project),
      state: latestRun?.state,
      runId: latestRun?.runId,
    };
  }

  const legacyProject = record(neutralized);
  if (!legacyProject) throw new Error("Persisted project snapshot is invalid.");
  upgradeLegacyBrdPrompts(legacyProject);
  if (invalidateApproval) invalidateLegacyApproval(legacyProject);
  const latestRun = records(legacyProject.workflowRuns).at(-1);
  return {
    snapshot: legacyProject,
    state: typeof latestRun?.state === "string" ? latestRun.state : undefined,
    runId: typeof latestRun?.runId === "string" ? latestRun.runId : undefined,
  };
}

export function neutralizeCanonicalProjectSnapshot(
  snapshot: unknown,
  invalidateApproval: boolean,
): CanonicalProject {
  return CanonicalProjectSchema.parse(
    neutralizePersistedProjectSnapshot(snapshot, invalidateApproval).snapshot,
  );
}
