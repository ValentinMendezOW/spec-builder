/** Map process reference links to existing views without running a workflow action. */
export function sdlcWorkspaceDestination(target: string, hasDocument: boolean) {
  switch (target) {
    case "setup":
      return "project-setup";
    case "sources":
      return "sources";
    case "readiness":
    case "discovery":
      return "readiness";
    case "draft":
      return hasDocument ? "prd-workspace" : "readiness";
    case "quality":
      return "quality-review";
    case "exports":
      return "exports";
    default:
      return null;
  }
}
