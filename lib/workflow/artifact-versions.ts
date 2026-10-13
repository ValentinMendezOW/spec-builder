import type { CanonicalProject } from "@/lib/schemas";

export function nextDraftVersion(
  project: Pick<CanonicalProject, "prdVersions">,
): string {
  const previous = project.prdVersions.map((version) =>
    Math.round(Number.parseFloat(version.version) * 10),
  );
  return ((Math.max(0, ...previous) + 1) / 10).toFixed(1);
}
export function approvedVersionFor(draftVersion: string): string {
  return `${Math.max(1, Number.parseFloat(draftVersion)).toFixed(1)}-approved`;
}
