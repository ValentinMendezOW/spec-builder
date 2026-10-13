import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { FeedbackPayloadSchema } from "@/lib/api/intake-payloads";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(
    request,
    context,
    "RECORD_FEEDBACK",
    FeedbackPayloadSchema,
  );
}
