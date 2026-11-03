import type { OnboardingDraft } from "@/lib/api/onboarding-schema";

type Language = "en" | "es";
type GuidanceField =
  | "businessProblem"
  | "outcomes"
  | "targetAudience"
  | "inScope"
  | "outOfScope"
  | "sourcePlan";
type OwnerField = "businessOwner" | "productOwner";

/** These notes use existing intake fields and never create answers or approvals. */
const topics = {
  evidence: {
    step: "problem",
    field: "businessProblem",
    owner: "businessOwner",
    text: [
      "Evidence for this problem is still to be located.",
      "Falta localizar evidencia de este problema.",
    ],
    label: ["Problem evidence", "Evidencia del problema"],
    impact: [
      "The observed problem cannot yet be checked against a source.",
      "Aún no se puede contrastar el problema observado con una fuente.",
    ],
  },
  measure: {
    step: "outcomes",
    field: "outcomes",
    owner: "businessOwner",
    text: [
      "The baseline and outcome target are still to be confirmed.",
      "Falta confirmar la situación actual y la meta del resultado.",
    ],
    label: ["Baseline and target", "Situación actual y meta"],
    impact: [
      "The expected benefit remains a proposal rather than a measured result.",
      "El beneficio esperado sigue siendo una propuesta, no un resultado medido.",
    ],
  },
  audience: {
    step: "outcomes",
    field: "targetAudience",
    owner: "productOwner",
    text: [
      "Users and customer segments are still to be confirmed.",
      "Falta confirmar los usuarios y segmentos de clientes.",
    ],
    label: ["Users and segments", "Usuarios y segmentos"],
    impact: [
      "Functional cases may omit users or eligibility boundaries.",
      "Los casos funcionales podrían omitir usuarios o límites de elegibilidad.",
    ],
  },
  channels: {
    step: "scope",
    field: "inScope",
    owner: "productOwner",
    text: [
      "The channels included in this change are still to be confirmed.",
      "Falta confirmar los canales incluidos en este cambio.",
    ],
    label: ["Channels", "Canales"],
    impact: [
      "The request does not yet establish where the change applies.",
      "La solicitud aún no delimita dónde aplica el cambio.",
    ],
  },
  rules: {
    step: "scope",
    field: "inScope",
    owner: "productOwner",
    text: [
      "Business rules and their exceptions are still to be confirmed.",
      "Falta confirmar las reglas de negocio y sus excepciones.",
    ],
    label: ["Rules and exceptions", "Reglas y excepciones"],
    impact: [
      "A draft must not present these rules as confirmed decisions.",
      "El borrador no debe presentar estas reglas como decisiones confirmadas.",
    ],
  },
  dependencies: {
    step: "scope",
    field: "inScope",
    owner: "productOwner",
    text: [
      "Dependencies and affected teams are still to be identified.",
      "Falta identificar las dependencias y los equipos afectados.",
    ],
    label: ["Dependencies and teams", "Dependencias y equipos"],
    impact: [
      "The impact assessment remains incomplete until the affected teams contribute.",
      "El análisis de impacto sigue incompleto hasta recibir los aportes de los equipos afectados.",
    ],
  },
  exclusions: {
    step: "scope",
    field: "outOfScope",
    owner: "productOwner",
    text: [
      "The exclusions and release boundaries are still to be decided.",
      "Falta decidir las exclusiones y los límites de la entrega.",
    ],
    label: ["Exclusions", "Exclusiones"],
    impact: [
      "The first release cannot yet be separated from later work.",
      "Aún no se puede separar la primera entrega del trabajo posterior.",
    ],
  },
  sources: {
    step: "sources",
    field: "sourcePlan",
    owner: "businessOwner",
    text: [
      "Supporting sources and their owners are still to be identified.",
      "Falta identificar las fuentes de respaldo y sus responsables.",
    ],
    label: ["Sources and owners", "Fuentes y responsables"],
    impact: [
      "A source plan alone does not support generated requirements.",
      "Un plan de fuentes por sí solo no respalda los requerimientos generados.",
    ],
  },
} as const satisfies Record<
  string,
  {
    step: OnboardingDraft["step"];
    field: GuidanceField;
    owner: OwnerField;
    text: readonly [string, string];
    label: readonly [string, string];
    impact: readonly [string, string];
  }
>;

export type OnboardingUnknownTopic = keyof typeof topics;

function hasNote(draft: OnboardingDraft, topic: OnboardingUnknownTopic) {
  const definition = topics[topic];
  const value = draft[definition.field];
  const text = Array.isArray(value) ? value.join("\n") : value;
  return definition.text.some((note) => text.includes(note));
}

export function onboardingUnknownTopics(
  draft: OnboardingDraft,
  language: Language,
) {
  const index = language === "es" ? 1 : 0;
  return (Object.keys(topics) as OnboardingUnknownTopic[]).map((id) => {
    const topic = topics[id];
    return {
      id,
      step: topic.step,
      field: topic.field,
      label: topic.label[index],
      impact: topic.impact[index],
      recorded: hasNote(draft, id),
      ownerName: draft[topic.owner].trim(),
      ownerRole:
        topic.owner === "businessOwner"
          ? language === "es"
            ? "Responsable de negocio"
            : "Business owner"
          : language === "es"
            ? "Responsable de producto"
            : "Product owner",
    };
  });
}

/** Explicit user action appends a literal pending note without overwriting authored words. */
export function recordOnboardingUnknown(
  draft: OnboardingDraft,
  topic: OnboardingUnknownTopic,
  language: Language,
): OnboardingDraft | null {
  if (hasNote(draft, topic)) return structuredClone(draft);
  const next = structuredClone(draft);
  const definition = topics[topic];
  const note = definition.text[language === "es" ? 1 : 0];
  const field = definition.field;
  if (field === "targetAudience") {
    if (next.targetAudience.length >= 100) return null;
    next.targetAudience = [...next.targetAudience, note];
  } else {
    const limits = {
      businessProblem: 1000,
      outcomes: 1000,
      inScope: 1500,
      outOfScope: 1500,
      sourcePlan: 500,
    };
    const value = next[field] ? `${next[field]}\n${note}` : note;
    if (value.length > limits[field]) return null;
    next[field] = value;
  }
  return next;
}
