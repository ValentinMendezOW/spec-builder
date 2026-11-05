import type { CanonicalProject } from "@/lib/schemas";

export const preparedBrdExamplePrefix = "project-example-brd-";
export const preparedBrdExampleMarker = "prepared-brd-example-v1";

/** Shared provenance check; a project name or the UI presentation toggle is not an execution mode. */
export function isPreparedBrdExample(project: CanonicalProject): boolean {
  return (
    project.metadata.projectId.startsWith(preparedBrdExamplePrefix) &&
    project.auditEvents.some(
      (event) =>
        event.actorType === "System" &&
        event.actorId === "prepared-brd-example" &&
        event.metadata.kind === preparedBrdExampleMarker,
    )
  );
}
