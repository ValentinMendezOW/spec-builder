import {
  WorkspaceStateSchema,
  type WorkspaceState,
} from "@/lib/ux/workspace-schema";

export type WorkspaceStage = WorkspaceState["currentStage"];

/** Destinations inspect existing workflow state; visiting a stage never runs it. */
export function workspaceStageDestination(
  stage: WorkspaceStage,
  hasDocument: boolean,
) {
  if (stage === "discovery") return "readiness";
  if (stage === "drafting") return hasDocument ? "prd-workspace" : "readiness";
  if (stage === "export") return "exports";
  return "quality-review";
}

/** Approval and quality share a view, and drafting may show its prerequisites. */
export function workspaceStageSelection(
  view: string,
  currentStage: WorkspaceStage,
  requestedStage: string | null,
): WorkspaceStage {
  const parsed =
    WorkspaceStateSchema.shape.currentStage.safeParse(requestedStage);
  if (
    parsed.success &&
    (workspaceStageDestination(parsed.data, true) === view ||
      workspaceStageDestination(parsed.data, false) === view)
  )
    return parsed.data;
  if (view === "readiness" || view === "sources" || view === "traceability")
    return "discovery";
  if (view === "prd-workspace") return "drafting";
  if (view === "quality-review") return "quality";
  if (view === "exports") return "export";
  return currentStage;
}
