// The canonical PRD contract stays intact so downstream demos remain available.
// This flag controls only the active product scope and its user-facing artifact.
export const downstreamDeliveryEnabled =
  process.env.NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY === "true";

// Voice input is paused at the product boundary. Set this to true in a reviewed
// code change to restore the preserved browser speech implementation.
export const voiceInputEnabled = false;

export const artifactLabel = downstreamDeliveryEnabled ? "PRD" : "BRD";
export const artifactSlug = artifactLabel.toLowerCase();
export const activeTemplateId = downstreamDeliveryEnabled
  ? "prd-standard-v1"
  : "brd-standard-v1";

export function assertDownstreamDeliveryEnabled(): void {
  if (downstreamDeliveryEnabled) return;
  throw Object.assign(
    new Error("Downstream delivery is unavailable in the active BRD scope."),
    { code: "FORBIDDEN" },
  );
}

export function visibleArtifactTitle(title: string): string {
  return downstreamDeliveryEnabled ? title : title.replace(/\bPRD\b/g, "BRD");
}

export function visibleSectionTitle(title: string): string {
  if (downstreamDeliveryEnabled) return title;
  return (
    {
      "Personas or user groups": "Business actors and customer segments",
      "User journeys": "Business process journeys",
      "Architecture and technology context": "Systems and integration context",
      "Acceptance and release criteria": "Business acceptance criteria",
    }[title] ?? title
  );
}
