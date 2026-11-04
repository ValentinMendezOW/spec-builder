/** Bank role names are proper labels and remain identical in English and Spanish. */
export const BBVA_ROLES = [
  "App Owner",
  "Secondary App Owner",
  "Tech Lead",
  "Scrum Master",
  "Product Owner",
  "Solutions Architect",
  "QA Coach",
  "Service Owner",
  "Service Reliability Lead",
  "Engineering Partner",
  "Risk Control Assurer",
  "Risk Control Specialist",
] as const;

export const LEGACY_ROLES = [
  "Business Analyst",
  "Architect",
  "Risk or Control Reviewer",
] as const;
export const STORED_ROLES = [...BBVA_ROLES, ...LEGACY_ROLES] as const;
export const ACTOR_ROLES = [...STORED_ROLES, "Administrator"] as const;
export const CURRENT_ACTOR_ROLES = [...BBVA_ROLES, "Administrator"] as const;
export type BankRole = (typeof BBVA_ROLES)[number];
export type ActorRole = (typeof ACTOR_ROLES)[number];

/** Display only: historical records, source quotations and approvals are not rewritten. */
export function roleLabel(value: string): string {
  return value;
}

export function isActorRole(value: unknown): value is ActorRole {
  return (
    typeof value === "string" &&
    (ACTOR_ROLES as readonly string[]).includes(value)
  );
}

/** Role selection expresses attribution in this prototype, not authentication. */
export function canSignOffRequirements(role: ActorRole): boolean {
  return (
    role === "App Owner" ||
    role === "Product Owner" ||
    (LEGACY_ROLES as readonly string[]).includes(role) ||
    role === "Administrator"
  );
}

export function canResolveReviewBlocker(role: ActorRole): boolean {
  return (
    canSignOffRequirements(role) ||
    [
      "Solutions Architect",
      "Architect",
      "Risk Control Assurer",
      "Risk Control Specialist",
      "Risk or Control Reviewer",
      "Administrator",
    ].includes(role)
  );
}

/** Keep a saved legacy selection available without offering it on a new record. */
export function participantRoleOptions(current?: string): readonly string[] {
  return current && !(BBVA_ROLES as readonly string[]).includes(current)
    ? [current, ...BBVA_ROLES]
    : BBVA_ROLES;
}
