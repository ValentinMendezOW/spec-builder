import { actionRoute, type ProjectRouteContext } from "@/lib/api/action-route";
import { z } from "zod";
export async function POST(request: Request, context: ProjectRouteContext) {
  return actionRoute(
    request,
    context,
    "ANSWER_CLARIFICATION",
    z
      .object({
        questionId: z.string().min(1).max(160),
        answer: z.string().trim().min(1).max(4_000).optional(),
        response: z.string().trim().min(1).max(4_000).optional(),
        disposition: z
          .enum([
            "Answered",
            "Deferred",
            "Not applicable",
            "Continue with assumption",
          ])
          .optional(),
      })
      .strict(),
  );
}
