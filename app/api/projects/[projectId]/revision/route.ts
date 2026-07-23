import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { z } from "zod";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(
    request,
    context,
    "APPLY_REVISION",
    z
      .object({
        findingIds: z.array(z.string().min(1).max(160)).max(100).default([]),
      })
      .strict(),
  );
}
