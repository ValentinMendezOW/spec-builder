import { STORED_ROLES } from "@/lib/bbva-roles";
import { demoAgentTranslation } from "@/lib/i18n/agent-translation-demo";
import type { ReadinessAnalysis, ReviewFinding } from "@/lib/schemas";

export type OperationResponseLanguage = "English" | "Spanish";

const referenceTypeLabels: readonly (readonly [string, string])[] = [
  ["requirement", "requisito"],
  ["dependency", "dependencia"],
  ["risk", "riesgo"],
  ["open-question", "pregunta pendiente"],
  ["affected-requirement", "requisito afectado"],
  ["source-requirement", "requisito de origen"],
];

function referenceTypeLabel(
  value: string,
  language: OperationResponseLanguage,
): string {
  const pair = referenceTypeLabels.find(
    ([en, es]) => value === en || value === es,
  );
  return pair?.[language === "Spanish" ? 1 : 0] ?? value;
}

// Only authored, frozen demo text is translated here. User/provider prose and
// evidence are never inferred, rewritten, or presented as translated citations.
const authoredPairs: readonly (readonly [string, string])[] = [
  ["Business context and scope", "Contexto de negocio y alcance"],
  ["Data requirements", "Requisitos de datos"],
  [
    "Business service and non-functional requirements",
    "Requisitos del servicio de negocio y no funcionales",
  ],
  [
    "In-scope business capabilities",
    "Capacidades de negocio incluidas en el alcance",
  ],
  [
    "Business and functional requirements",
    "Requisitos de negocio y funcionales",
  ],
  ["Risks and controls", "Riesgos y controles"],
  ["Business Analyst", "Business Analyst"],
  ["Product Owner", "Product Owner"],
  ["Architect", "Architect"],
  ["Risk or Control Reviewer", "Risk or Control Reviewer"],
  [
    "The accountable owner for the reuse-window trigger has not been confirmed.",
    "No se ha confirmado quién es responsable de decidir el inicio del periodo de reutilización.",
  ],
  [
    "Make the acceptance criterion observable and testable without expanding channel scope.",
    "Hacer que el criterio de aceptación sea observable y verificable sin ampliar el alcance de canales.",
  ],
  [
    "Initial structured live-model PRD draft",
    "Borrador inicial estructurado del PRD generado por el modelo",
  ],
  [
    "Initial deterministic demo generation",
    "Generación inicial determinista de demostración",
  ],
  [
    "Targeted structured live-model revision",
    "Revisión específica estructurada del modelo",
  ],
  [
    "Targeted acceptance-criteria revision",
    "Revisión específica de criterios de aceptación",
  ],
  ["No canonical PRD is available.", "No hay un PRD canónico disponible."],
  [
    "Generate and validate a canonical PRD before review or export.",
    "Genera y valida un PRD canónico antes de revisar o exportar.",
  ],
  [
    "The canonical project does not satisfy the strict runtime schema.",
    "El proyecto canónico no cumple el esquema estricto de validación.",
  ],
  [
    "Reject the payload and correct the reported schema paths before saving it.",
    "Rechaza los datos y corrige las rutas del esquema indicadas antes de guardarlos.",
  ],
  [
    "Add the configured section before approval; unavailable information must remain explicit in its content.",
    "Agrega la sección configurada antes de aprobar; la información no disponible debe quedar explícita en su contenido.",
  ],
  [
    "Provide reviewable content or keep approval blocked until the required information is available.",
    "Proporciona contenido que pueda revisarse o mantén bloqueada la aprobación hasta disponer de la información necesaria.",
  ],
  [
    "Mark it Empty/Draft or provide reviewed content.",
    "Márcala como vacía o borrador, o proporciona contenido revisado.",
  ],
  [
    "Select an existing included source chunk and quote only evidence present in that chunk.",
    "Selecciona un fragmento existente de una fuente incluida y cita únicamente evidencia presente en ese fragmento.",
  ],
  [
    "Assign one stable unique ID to each atomic requirement.",
    "Asigna un identificador estable y único a cada requisito individual.",
  ],
  [
    "Use REQ-<CATEGORY>-<three digit sequence>.",
    "Usa REQ-<CATEGORY>-<secuencia de tres dígitos>.",
  ],
  [
    "Add observable, testable acceptance criteria.",
    "Agrega criterios de aceptación observables y comprobables.",
  ],
  [
    "Add at least one concrete, non-placeholder acceptance criterion before approval.",
    "Agrega al menos un criterio de aceptación concreto, sin marcadores pendientes, antes de aprobar.",
  ],
  [
    "Add a valid stored source reference or mark the requirement inferred for human confirmation.",
    "Agrega una referencia válida a una fuente guardada o marca el requisito como inferido para su confirmación humana.",
  ],
  [
    "Resolve or reject the inference before approving it.",
    "Resuelve o rechaza la inferencia antes de aprobarla.",
  ],
  [
    "Replace it with explicit content or a visible open question.",
    "Sustituye el marcador por contenido explícito o una pregunta pendiente visible.",
  ],
  [
    "Keep one canonical atomic requirement and preserve mappings in the change log.",
    "Conserva un único requisito canónico individual y preserva sus relaciones en el historial de cambios.",
  ],
  [
    "Use only identifiers present in the same canonical PRD.",
    "Usa únicamente identificadores presentes en el mismo PRD canónico.",
  ],
  [
    "Provide a concise non-empty Summary before export.",
    "Proporciona un resumen breve y no vacío antes de exportar.",
  ],
  [
    "Reference an existing Epic/Story temporary ID or remove the parent.",
    "Referencia un identificador temporal existente de épica o historia, o elimina el elemento padre.",
  ],
  [
    "Reject the transition and use the inspectable state policy.",
    "Rechaza la transición y usa la política de estados verificable.",
  ],
  [
    "An approval was not recorded by a human actor.",
    "Una aprobación no fue registrada por una persona.",
  ],
  [
    "Remove the approval and require an explicit authorized human action.",
    "Retira la aprobación y exige una acción humana explícita y autorizada.",
  ],
  [
    "Review and edit the affected draft content as needed, run the quality review, then explicitly confirm this exact version reflects the recorded human decision before final sign-off.",
    "Revisa y edita el contenido afectado del borrador, ejecuta la revisión de calidad y confirma explícitamente que esta versión exacta refleja la decisión humana registrada antes de la aprobación final.",
  ],
  ["Functional requirements", "Requisitos funcionales"],
  ["Objectives and measurable outcomes", "Objetivos y resultados medibles"],
  ["User journeys", "Recorridos de usuario"],
  ["Dependencies", "Dependencias"],
  ["Decisions", "Decisiones"],
];

/** Exact authored copy only; unknown text retains its literal provenance. */
export function operationNarrative(
  text: string,
  language: OperationResponseLanguage,
): string {
  if ((STORED_ROLES as readonly string[]).includes(text)) return text;
  const pair = authoredPairs.find(([en, es]) => text === en || text === es);
  return (
    pair?.[language === "Spanish" ? 1 : 0] ??
    demoAgentTranslation(text, language === "Spanish" ? "es" : "en") ??
    text
  );
}

/** A newly authored question can quote unknown text without claiming translation. */
export function operationQuotedDetail(
  text: string,
  language: OperationResponseLanguage,
): string {
  const translated = operationNarrative(text, language);
  if (
    authoredPairs.some(([en, es]) => text === en || text === es) ||
    demoAgentTranslation(text, language === "Spanish" ? "es" : "en") !== null
  )
    return translated;
  return language === "Spanish"
    ? `Texto original: «${text}»`
    : `Original text: “${text}”`;
}

export function demoReadinessInLanguage(
  readiness: ReadinessAnalysis,
  language: OperationResponseLanguage,
): ReadinessAnalysis {
  const translated = structuredClone(readiness);
  for (const key of [
    "confirmedInformation",
    "missingInformation",
    "contradictions",
    "ambiguities",
    "unsupportedAssumptions",
    "missingStakeholders",
    "missingNonFunctionalAreas",
    "criticalBlockers",
    "nonBlockingGaps",
    "recommendedSourceAdditions",
  ] as const)
    translated[key] = translated[key].map((text) =>
      operationNarrative(text, language),
    );
  translated.clarificationQuestions = translated.clarificationQuestions.map(
    (question) => ({
      ...question,
      question: operationNarrative(question.question, language),
      rationale: operationNarrative(question.rationale, language),
      affectedSection: operationNarrative(question.affectedSection, language),
    }),
  );
  return translated;
}

export function demoReviewFindingInLanguage(
  finding: ReviewFinding,
  language: OperationResponseLanguage,
): ReviewFinding {
  return {
    ...structuredClone(finding),
    affectedSection:
      finding.affectedSection === null
        ? null
        : operationNarrative(finding.affectedSection, language),
    explanation: operationNarrative(finding.explanation, language),
    proposedRemediation: operationNarrative(
      finding.proposedRemediation,
      language,
    ),
  };
}

/** Fixed server templates can be presented in either language; captured data stays literal. */
export function deterministicReviewFindingInLanguage(
  finding: ReviewFinding,
  language: OperationResponseLanguage,
): ReviewFinding {
  if (finding.source !== "Deterministic") return structuredClone(finding);
  const translated = demoReviewFindingInLanguage(finding, language);
  const spanishTemplates: ReadonlyArray<
    readonly [RegExp, (...values: string[]) => string]
  > = [
    [
      /^Configured required (BRD|PRD) section '(.+)' is missing\.$/s,
      (artifact, title) =>
        `Falta la sección obligatoria configurada del ${artifact}: «${title}».`,
    ],
    [
      /^Configured required (BRD|PRD) section '(.+)' is empty\.$/s,
      (artifact, title) =>
        `La sección obligatoria configurada del ${artifact} está vacía: «${title}».`,
    ],
    [
      /^Section '(.+)' is marked (Complete|Approved) but is empty\.$/s,
      (title, status) =>
        `La sección «${title}» está marcada como ${status === "Complete" ? "Completa" : "Aprobada"} pero está vacía.`,
    ],
    [
      /^(.+) contains an invalid or fabricated source reference\.$/s,
      (label) =>
        `«${label}» contiene una referencia inválida o inventada a una fuente.`,
    ],
    [
      /^Requirement ID (.+) is not unique\.$/s,
      (id) => `El identificador de requisito ${id} no es único.`,
    ],
    [
      /^Requirement ID (.+) does not follow the stable convention\.$/s,
      (id) =>
        `El identificador de requisito ${id} no sigue la convención establecida.`,
    ],
    [
      /^(.+) has no acceptance criteria\.$/s,
      (id) => `${id} no tiene criterios de aceptación.`,
    ],
    [
      /^(.+) uses mandatory language but has no reviewable acceptance criterion\.$/s,
      (id) =>
        `${id} usa lenguaje obligatorio, pero no tiene un criterio de aceptación que pueda revisarse.`,
    ],
    [
      /^(.+) has no source reference and is not marked inferred\.$/s,
      (id) =>
        `${id} no tiene una referencia a una fuente ni está marcado como inferido.`,
    ],
    [
      /^(.+) is both unresolved and approved\.$/s,
      (id) => `${id} está pendiente de resolución y aprobado al mismo tiempo.`,
    ],
    [
      /^(.+) contains an unresolved placeholder\.$/s,
      (id) => `${id} contiene un marcador pendiente de resolver.`,
    ],
    [
      /^Requirements (.+) have identical normalized statements\.$/s,
      (ids) =>
        `Los requisitos ${ids} tienen enunciados normalizados idénticos.`,
    ],
    [
      /^(.+) contains unknown (requirement|dependency|risk|open-question|affected-requirement|source-requirement) references: (.+)\.$/s,
      (id, referenceType, ids) =>
        `${id} contiene referencias desconocidas de tipo ${referenceTypeLabel(referenceType, "Spanish")}: ${ids}.`,
    ],
    [/^(.+) has an empty Summary\.$/s, (id) => `${id} tiene un resumen vacío.`],
    [
      /^(.+) references unknown parent (.+)\.$/s,
      (id, parent) =>
        `${id} referencia un elemento padre desconocido: ${parent}.`,
    ],
    [
      /^(.+) records a prohibited (.+) -> (.+) transition\.$/s,
      (id, before, after) =>
        `${id} registra una transición prohibida de ${before} a ${after}.`,
    ],
    [
      /^The human resolution of “(.+)” requires reconciliation with draft (.+)\. Recording the decision did not update the document prose\.$/s,
      (description, version) =>
        `La resolución humana de «${description}» requiere conciliarse con el borrador ${version}. Registrar la decisión no actualizó el texto del documento.`,
    ],
  ];
  const englishTemplates: ReadonlyArray<
    readonly [RegExp, (...values: string[]) => string]
  > = [
    [
      /^Falta la sección obligatoria configurada del (BRD|PRD): «(.+)»\.$/s,
      (artifact, title) =>
        `Configured required ${artifact} section '${title}' is missing.`,
    ],
    [
      /^La sección obligatoria configurada del (BRD|PRD) está vacía: «(.+)»\.$/s,
      (artifact, title) =>
        `Configured required ${artifact} section '${title}' is empty.`,
    ],
    [
      /^La sección «(.+)» está marcada como (Completa|Aprobada|Complete|Approved) pero está vacía\.$/s,
      (title, status) =>
        `Section '${title}' is marked ${status === "Completa" || status === "Complete" ? "Complete" : "Approved"} but is empty.`,
    ],
    [
      /^«(.+)» contiene una referencia inválida o inventada a una fuente\.$/s,
      (label) => `${label} contains an invalid or fabricated source reference.`,
    ],
    [
      /^El identificador de requisito (.+) no es único\.$/s,
      (id) => `Requirement ID ${id} is not unique.`,
    ],
    [
      /^El identificador de requisito (.+) no sigue la convención establecida\.$/s,
      (id) => `Requirement ID ${id} does not follow the stable convention.`,
    ],
    [
      /^(.+) no tiene criterios de aceptación\.$/s,
      (id) => `${id} has no acceptance criteria.`,
    ],
    [
      /^(.+) usa lenguaje obligatorio, pero no tiene un criterio de aceptación que pueda revisarse\.$/s,
      (id) =>
        `${id} uses mandatory language but has no reviewable acceptance criterion.`,
    ],
    [
      /^(.+) no tiene una referencia a una fuente ni está marcado como inferido\.$/s,
      (id) => `${id} has no source reference and is not marked inferred.`,
    ],
    [
      /^(.+) está pendiente de resolución y aprobado al mismo tiempo\.$/s,
      (id) => `${id} is both unresolved and approved.`,
    ],
    [
      /^(.+) contiene un marcador pendiente de resolver\.$/s,
      (id) => `${id} contains an unresolved placeholder.`,
    ],
    [
      /^Los requisitos (.+) tienen enunciados normalizados idénticos\.$/s,
      (ids) => `Requirements ${ids} have identical normalized statements.`,
    ],
    [
      /^(.+) contiene referencias desconocidas de tipo (requisito|dependencia|riesgo|pregunta pendiente|requisito afectado|requisito de origen|requirement|dependency|risk|open-question|affected-requirement|source-requirement): (.+)\.$/s,
      (id, referenceType, ids) =>
        `${id} contains unknown ${referenceTypeLabel(referenceType, "English")} references: ${ids}.`,
    ],
    [/^(.+) tiene un resumen vacío\.$/s, (id) => `${id} has an empty Summary.`],
    [
      /^(.+) referencia un elemento padre desconocido: (.+)\.$/s,
      (id, parent) => `${id} references unknown parent ${parent}.`,
    ],
    [
      /^(.+) registra una transición prohibida de (.+) a (.+)\.$/s,
      (id, before, after) =>
        `${id} records a prohibited ${before} -> ${after} transition.`,
    ],
    [
      /^La resolución humana de «(.+)» requiere conciliarse con el borrador (.+)\. Registrar la decisión no actualizó el texto del documento\.$/s,
      (description, version) =>
        `The human resolution of “${description}” requires reconciliation with draft ${version}. Recording the decision did not update the document prose.`,
    ],
  ];
  const templates =
    language === "Spanish" ? spanishTemplates : englishTemplates;
  for (const [pattern, render] of templates) {
    const match = finding.explanation.match(pattern);
    if (!match) continue;
    translated.explanation = render(...match.slice(1));
    break;
  }
  return translated;
}
