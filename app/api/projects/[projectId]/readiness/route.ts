import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(request, context, "RUN_READINESS");
}
