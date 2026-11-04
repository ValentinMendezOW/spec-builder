import type {
  CanonicalProject,
  ClarificationQuestion,
  StakeholderInput,
} from "@/lib/schemas";
import {
  operationNarrative,
  operationQuotedDetail,
  type OperationResponseLanguage,
} from "@/lib/workflow/operation-narrative-language";

export const DEFAULT_STAKEHOLDER_ROLES = [
  "App Owner",
  "Product Owner",
  "Solutions Architect",
  "Risk Control Assurer",
] as const;

/** Named contributors are supplied by people; inferred names remain role labels. */
export function stakeholderChecklist(
  project: CanonicalProject,
): StakeholderInput[] {
  if (project.stakeholderInputs.length)
    return structuredClone(project.stakeholderInputs);
  return DEFAULT_STAKEHOLDER_ROLES.map((targetRole, index) => ({
    stakeholderId: `stakeholder-${index + 1}`,
    name:
      targetRole === "Product Owner"
        ? project.metadata.productOwner
        : targetRole,
    targetRole,
    inputStatus: "Pending",
    response: "",
    updatedAt: project.metadata.updatedAt,
  }));
}

const roleQuestions: Record<StakeholderInput["targetRole"], string> = {
  "App Owner":
    "Which application behavior, functional rules, dependencies and source evidence must this request address? Coordinate the analysis with the Product Owner and identify decisions still needed.",
  "Secondary App Owner":
    "For your affected application, which behavior, dependencies, impact and evidence must be added to the analysis? Identify anything not yet confirmed.",
  "Tech Lead":
    "Which implementation constraints, dependencies and technical decisions need evidence or specialist review before design?",
  "Scrum Master":
    "Which participant inputs and decisions are outstanding, who must respond, and what coordination or timing is needed? Coordination does not approve a business rule or document.",
  "Solutions Architect":
    "Which integrations, architectural constraints and affected services require evidence or specialist review?",
  "QA Coach":
    "Which testability, coverage, test-strategy and quality questions remain unresolved?",
  "Service Owner":
    "Which service responsibilities, operational dependencies and service commitments must be confirmed?",
  "Service Reliability Lead":
    "Which reliability, observability and operational readiness requirements need supporting evidence?",
  "Engineering Partner":
    "Which cross-team dependencies, capacity and prioritization decisions need coordination with the accountable owners?",
  "Risk Control Assurer":
    "Which risks, controls and documented acceptance decisions require the accountable specialist's review?",
  "Risk Control Specialist":
    "Which specialist risk or control requirements, exceptions and evidence need to be recorded?",

  "Business Analyst":
    "Which current user workflow, pain point, exceptions, and source evidence must this request address?",
  "Product Owner":
    "Which outcomes and measurable success criteria matter most, and which users, capabilities, and release boundaries are excluded?",
  Architect:
    "Which integrations, constraints, service targets, and current implementation evidence could change the proposed scope?",
  "Risk or Control Reviewer":
    "Which policies, privacy obligations, retention decisions, controls, and conflicting evidence need an accountable decision?",
};

const roleQuestionsSpanish: Record<StakeholderInput["targetRole"], string> = {
  "App Owner":
    "¿Qué comportamiento de la aplicación, reglas funcionales, dependencias y evidencia debe abordar la solicitud? Coordina el análisis con Product Owner e identifica las decisiones pendientes.",
  "Secondary App Owner":
    "Para tu aplicación afectada, ¿qué comportamiento, dependencias, impacto y evidencia deben incorporarse al análisis? Identifica lo que falta confirmar.",
  "Tech Lead":
    "¿Qué restricciones de implementación, dependencias y decisiones técnicas necesitan evidencia o revisión especializada antes del diseño?",
  "Scrum Master":
    "¿Qué aportaciones y decisiones faltan, quién debe responder y qué coordinación o plazo se necesita? La coordinación no aprueba reglas de negocio ni documentos.",
  "Solutions Architect":
    "¿Qué integraciones, restricciones de arquitectura y servicios afectados requieren evidencia o revisión especializada?",
  "QA Coach":
    "¿Qué preguntas de verificabilidad, cobertura, estrategia de pruebas y calidad siguen pendientes?",
  "Service Owner":
    "¿Qué responsabilidades del servicio, dependencias operativas y compromisos se deben confirmar?",
  "Service Reliability Lead":
    "¿Qué requisitos de fiabilidad, observabilidad y preparación operativa necesitan evidencia?",
  "Engineering Partner":
    "¿Qué dependencias entre equipos, capacidad y decisiones de prioridad requieren coordinación con los responsables?",
  "Risk Control Assurer":
    "¿Qué riesgos, controles y decisiones documentadas de aceptación requieren revisión del especialista responsable?",
  "Risk Control Specialist":
    "¿Qué requisitos especializados de riesgo o control, excepciones y evidencia se deben registrar?",

  "Business Analyst":
    "¿Qué proceso actual, problema del usuario, excepciones y evidencia de las fuentes debe abordar esta solicitud?",
  "Product Owner":
    "¿Qué resultados y criterios medibles de éxito son prioritarios y qué usuarios, capacidades y límites de la versión quedan fuera?",
  Architect:
    "¿Qué integraciones, restricciones, objetivos de servicio y evidencia de la implementación actual podrían cambiar el alcance propuesto?",
  "Risk or Control Reviewer":
    "¿Qué políticas, obligaciones de privacidad, decisiones de retención, controles y evidencia contradictoria requieren una decisión del responsable?",
};

export function stakeholderQuestion(
  projectId: string,
  stakeholder: StakeholderInput,
  language: CanonicalProject["metadata"]["outputLanguage"] = "English",
): ClarificationQuestion {
  return {
    questionId: `cq-${stakeholder.stakeholderId}`,
    projectId,
    question: `${stakeholder.name}: ${(language === "Spanish" ? roleQuestionsSpanish : roleQuestions)[stakeholder.targetRole]}`,
    priority: "High",
    affectedSection: operationNarrative(
      [
        "Architect",
        "Solutions Architect",
        "Tech Lead",
        "Service Owner",
        "Service Reliability Lead",
      ].includes(stakeholder.targetRole)
        ? "Business service and non-functional requirements"
        : [
              "Risk or Control Reviewer",
              "Risk Control Assurer",
              "Risk Control Specialist",
            ].includes(stakeholder.targetRole)
          ? "Risks and controls"
          : "Business context and scope",
      language,
    ),
    affectedRequirementId: null,
    targetRole: stakeholder.targetRole,
    purpose: "Stakeholder input",
    stakeholderId: stakeholder.stakeholderId,
    sourceReferences: [],
    rationale:
      language === "Spanish"
        ? `Recoge la aportación de ${operationNarrative(stakeholder.targetRole, language)} antes de tratar la funcionalidad solicitada como un requisito de negocio definitivo.`
        : `Capture ${stakeholder.targetRole} input before treating the requested feature as a settled business requirement.`,
    status:
      stakeholder.inputStatus === "Contributed"
        ? "Answered"
        : stakeholder.inputStatus === "Not required"
          ? "Not applicable"
          : "Open",
  };
}

/** Deterministic questions complement source synthesis and cannot invent answers. */
export function discoveryQuestions(
  project: CanonicalProject,
  language: OperationResponseLanguage = project.metadata.outputLanguage,
): ClarificationQuestion[] {
  const common = {
    projectId: project.metadata.projectId,
    priority: "High" as const,
    affectedSection: operationNarrative("Business context and scope", language),
    affectedRequirementId: null,
    targetRole: "Product Owner" as const,
    stakeholderId: null,
    sourceReferences: [],
    status: "Open" as const,
  };
  const spanish = language === "Spanish";
  return [
    {
      ...common,
      questionId: "cq-core-problem",
      purpose: "Problem challenge",
      question: spanish
        ? "¿Qué problema de negocio o del usuario hay que resolver, qué evidencia lo demuestra y por qué la funcionalidad solicitada es mejor que las alternativas?"
        : "What business or user problem needs solving, what evidence shows it exists, and why would the requested feature address it better than alternatives?",
      rationale: spanish
        ? "Validar la necesidad real y contrastarla con las fuentes antes de elegir una solución."
        : "Challenge the proposed solution against the core need and the selected source evidence before drafting.",
    },
    {
      ...common,
      questionId: "cq-scope-boundaries",
      purpose: "Scope",
      question: spanish
        ? "¿Qué usuarios, procesos y resultados medibles entran en esta versión, qué queda fuera y qué gaps o conflictos de las fuentes requieren confirmación?"
        : "Which users, workflows, and measurable outcomes are in this release, what is explicitly out of scope, and which source gaps or conflicts still need confirmation?",
      rationale: spanish
        ? "Cerrar límites de alcance y mantener visibles los gaps sin inventar requisitos."
        : "Close scope boundaries and keep unresolved gaps visible without inventing requirements.",
    },
  ];
}

export function enrichReadinessIntake(
  project: CanonicalProject,
  language: OperationResponseLanguage = project.metadata.outputLanguage,
): void {
  if (!project.readiness || project.prd) return;
  project.stakeholderInputs = stakeholderChecklist(project);
  const additional = [
    ...discoveryQuestions(project, language),
    ...project.stakeholderInputs.map((stakeholder) =>
      stakeholderQuestion(project.metadata.projectId, stakeholder, language),
    ),
  ];
  for (const [index, contradiction] of project.readiness.contradictions
    .slice(0, 6)
    .entries()) {
    additional.push({
      ...discoveryQuestions(project, language)[0]!,
      questionId: `cq-source-conflict-${index + 1}`,
      purpose: "Contradiction",
      question:
        `${language === "Spanish" ? "¿Qué interpretación debe prevalecer en este conflicto de fuentes y quién confirma la decisión?" : "Which interpretation should govern this source conflict, and who confirms the decision?"} ${operationQuotedDetail(contradiction, language)}`.slice(
          0,
          1_000,
        ),
      rationale:
        language === "Spanish"
          ? "Las fuentes discrepan. Registra una resolución humana responsable antes de redactar; una sugerencia de IA no puede resolver el conflicto."
          : "The source statements disagree. Record an accountable human resolution before drafting; an AI suggestion cannot settle it.",
    });
  }
  for (const question of additional) {
    const existing = project.clarificationQuestions.find(
      (existing) => existing.questionId === question.questionId,
    );
    if (!existing) project.clarificationQuestions.push(question);

    if (
      question.stakeholderId &&
      question.status !== "Open" &&
      !project.clarificationAnswers.some(
        (answer) => answer.questionId === question.questionId,
      )
    ) {
      const entry = project.stakeholderInputs.find(
        (entry) => entry.stakeholderId === question.stakeholderId,
      )!;
      project.clarificationAnswers.push({
        answerId: `answer-${question.questionId}`,
        questionId: question.questionId,
        disposition:
          entry.inputStatus === "Contributed" ? "Answered" : "Not applicable",
        response: entry.response,
        answeredBy: entry.name,
        answeredAt: entry.updatedAt,
      });
    }
  }
  project.readiness.clarificationQuestions = structuredClone(
    project.clarificationQuestions,
  );
}
