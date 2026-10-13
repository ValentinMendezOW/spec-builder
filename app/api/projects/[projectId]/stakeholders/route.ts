import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { StakeholderPayloadSchema } from "@/lib/api/intake-payloads";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(
    request,
    context,
    "SAVE_STAKEHOLDER",
    StakeholderPayloadSchema,
  );
}
