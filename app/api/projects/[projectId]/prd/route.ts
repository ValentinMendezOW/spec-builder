import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { PrdEditPayloadSchema } from "@/lib/api/prd-edit-schema";
export async function PATCH(request: Request, context: ProjectRouteContext) {
  return actionRoute(request, context, "SAVE_PRD", PrdEditPayloadSchema);
}
