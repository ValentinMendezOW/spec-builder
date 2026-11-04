import { ActorRoleSchema } from "@/lib/schemas";
import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { z } from "zod";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(
    request,
    context,
    "APPROVE_PRD",
    z
      .object({
        confirmed: z.literal(true),
        version: z.string().min(1).max(40),
        approvalRationale: z.string().trim().min(10).max(4_000).optional(),
        actorId: z.string().min(1).max(160).optional(),
        actorDisplayName: z.string().min(1).max(200).optional(),
        actorRole: ActorRoleSchema.optional(),
      })
      .strict(),
  );
}
