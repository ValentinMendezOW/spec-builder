import { requestActor } from "@/lib/api/request-actor";
import { ActorRoleSchema } from "@/lib/schemas";
import { z } from "zod";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import {
  StartNewVersionPayloadSchema,
  ClarificationPayloadSchema,
  ResolveIntakeBlockerPayloadSchema,
  SetDocumentLanguagePayloadSchema,
  OperationLanguagePayloadSchema,
  RevisionPayloadSchema,
} from "@/lib/api/intake-payloads";
import { PrdEditPayloadSchema } from "@/lib/api/prd-edit-schema";
import { executeProjectAction, publicProject } from "@/lib/api/project-service";

const EmptyPayloadSchema = z.object({}).strict();
const ActionRequestSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("SET_DOCUMENT_LANGUAGE"),
      payload: SetDocumentLanguagePayloadSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("START_NEW_VERSION"),
      payload: StartNewVersionPayloadSchema,
    })
    .strict(),
  z
    .object({
      action: z.enum([
        "RUN_READINESS",
        "GENERATE_PRD",
        "RUN_REVIEW",
        "REQUEST_HUMAN_REVIEW",
        "GENERATE_JIRA",
        "EXPORT",
      ]),
      payload: OperationLanguagePayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      action: z.literal("RESET_DEMO"),
      payload: EmptyPayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      action: z.literal("RESOLVE_INTAKE_BLOCKER"),
      payload: ResolveIntakeBlockerPayloadSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("ANSWER_CLARIFICATION"),
      payload: ClarificationPayloadSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("APPLY_REVISION"),
      payload: RevisionPayloadSchema.default({ findingIds: [] }),
    })
    .strict(),
  z
    .object({
      action: z.literal("SAVE_PRD"),
      payload: PrdEditPayloadSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("APPROVE_PRD"),
      payload: z
        .object({
          version: z.string().min(1).max(40),
          confirmed: z.literal(true),
          approvalRationale: z.string().trim().min(10).max(4_000).optional(),
          actorId: z.string().min(1).max(160).optional(),
          actorDisplayName: z.string().min(1).max(200).optional(),
          actorRole: ActorRoleSchema.optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("JIRA_DRY_RUN"),
      payload: z
        .object({ confirm: z.boolean().optional() })
        .strict()
        .default({}),
    })
    .strict(),
  z
    .object({
      action: z.literal("OVERRIDE_BLOCKER"),
      payload: z
        .object({
          rationale: z.string().trim().min(10).max(4_000),
          findingId: z.string().min(1).max(160).optional(),
          findingIds: z.array(z.string().min(1).max(160)).max(100).optional(),
          actorId: z.string().min(1).max(160).optional(),
          actorDisplayName: z.string().min(1).max(200).optional(),
          actorRole: ActorRoleSchema.optional(),
        })
        .strict(),
    })
    .strict(),
]);
type Context = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { projectId } = await context.params;
    const body = ActionRequestSchema.parse(await request.json());
    const project = await executeProjectAction(
      projectId,
      body.action,
      body.payload,
      { correlationId: id, actor: requestActor(request) },
    );
    return ok(publicProject(project), id);
  } catch (error) {
    return routeError(error, id);
  }
}
