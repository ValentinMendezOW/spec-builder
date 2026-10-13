import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { StartNewVersionPayloadSchema } from "@/lib/api/intake-payloads";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(
    request,
    context,
    "START_NEW_VERSION",
    StartNewVersionPayloadSchema,
  );
}
