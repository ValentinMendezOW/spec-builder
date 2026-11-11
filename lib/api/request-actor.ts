import { z } from "zod";
import { isActorRole } from "@/lib/bbva-roles";
import { ActorRoleSchema } from "@/lib/schemas";

/** Browser declarations are attribution, never authentication or authorization. */
export const LocalActorSchema = z
  .object({
    id: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/)
      .max(160),
    name: z.string().trim().min(1).max(200).nullable(),
    role: ActorRoleSchema.nullable(),
  })
  .strict();

export type DecisionActor = {
  actorType: "Human" | "System" | "Model";
  actorId: string | null;
  actorDisplayName: string | null;
  actorRole: z.infer<typeof ActorRoleSchema> | null;
  identityKind:
    | "authenticated"
    | "local-declared"
    | "system"
    | "model"
    | "unknown";
};

export function requestActor(request: Request): DecisionActor | undefined {
  const header = request.headers.get("x-specbuilder-actor");
  if (!header) return undefined;
  // No authenticated identity can be supplied by a browser header.
  let raw: unknown;
  try {
    if (header.length > 4096) throw new Error();
    raw = JSON.parse(decodeURIComponent(header));
  } catch {
    throw Object.assign(new Error("Invalid local author declaration."), {
      code: "CONFLICT",
    });
  }
  const actor = LocalActorSchema.parse(raw);
  return {
    actorType: "Human",
    actorId: actor.id,
    actorDisplayName: actor.name,
    actorRole: actor.role,
    identityKind: "local-declared",
  };
}

/** Compatibility for callers that explicitly supplied a name before local identity. */
export function payloadActor(payload: Record<string, unknown>): DecisionActor {
  const name =
    typeof payload.actorDisplayName === "string" &&
    payload.actorDisplayName.trim() &&
    !isActorRole(payload.actorDisplayName)
      ? payload.actorDisplayName.trim()
      : null;
  return {
    actorType: "Human",
    actorId: typeof payload.actorId === "string" ? payload.actorId : null,
    actorDisplayName: name,
    actorRole: isActorRole(payload.actorRole) ? payload.actorRole : null,
    identityKind: name ? "local-declared" : "unknown",
  };
}
