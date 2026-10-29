import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { OperationLanguagePayloadSchema } from "@/lib/api/intake-payloads";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(
    request,
    context,
    "RUN_READINESS",
    OperationLanguagePayloadSchema,
  );
}
