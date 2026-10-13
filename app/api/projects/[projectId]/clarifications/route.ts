import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { ClarificationPayloadSchema } from "@/lib/api/intake-payloads";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(
    request,
    context,
    "ANSWER_CLARIFICATION",
    ClarificationPayloadSchema,
  );
}
