import type { PRDDocument, SourceDocument } from "@/lib/schemas";

/** Curated synthetic journeys for the prepared Alta Digital PyME example only.
 * Each one keeps the corresponding frozen requirement's literal source refs.
 * The historic consent fixture and existing saved documents are not rewritten.
 */
export function preparedAnalysisJourneys(
  document: PRDDocument,
): PRDDocument["userJourneys"] {
  const es = document.language === "Spanish";
  const t = (en: string, spanish: string) => (es ? spanish : en);
  const definitions = [
    {
      requirementId: "REQ-FUN-001",
      journeyId: document.userJourneys[0]?.journeyId ?? "journey-capture",
      actor: t("Authenticated applicant", "Solicitante autenticado"),
      steps: [
        t(
          "Authenticate in an eligible pilot channel.",
          "Autenticarse en un canal elegible del piloto.",
        ),
        t(
          "Resume the existing application.",
          "Reanudar la solicitud existente.",
        ),
        t(
          "Retrieve the same dossier_id and current document statuses.",
          "Recuperar el mismo dossier_id y los estados documentales actuales.",
        ),
      ],
    },
    {
      requirementId: "REQ-FUN-002",
      journeyId: "journey-document-reuse",
      actor: t(
        "Applicant with an eligible verified document",
        "Solicitante con un documento verificado elegible",
      ),
      steps: [
        t(
          "Reach a document requirement in the existing dossier.",
          "Llegar a un requisito documental del expediente existente.",
        ),
        t(
          "Check whether an eligible verified document already exists.",
          "Comprobar si ya existe un documento verificado elegible.",
        ),
        t(
          "Reuse the eligible document and explain its reuse status without requesting a duplicate upload.",
          "Reutilizar el documento elegible y explicar su estado sin solicitar otra carga.",
        ),
      ],
    },
    {
      requirementId: "REQ-SEC-001",
      journeyId: "journey-controlled-access",
      actor: t(
        "Authorized operations reviewer",
        "Revisor de operaciones autorizado",
      ),
      steps: [
        t(
          "Request access to a document in the dossier.",
          "Solicitar acceso a un documento del expediente.",
        ),
        t(
          "Check the scan result, checksum and the requesting role.",
          "Comprobar el resultado del análisis, la suma de comprobación y el rol solicitante.",
        ),
        t(
          "Deny access to unscanned or checksum-mismatched content and unauthorized roles; record the attributable control event.",
          "Denegar el acceso a contenido sin analizar, con una suma de comprobación incorrecta o a roles sin autorización; registrar el evento de control atribuible.",
        ),
      ],
    },
  ];
  return definitions.map(({ requirementId, journeyId, actor, steps }) => {
    const requirement = document.requirements.find(
      (item) => item.requirementId === requirementId,
    );
    const criterion = requirement?.acceptanceCriteria[0];
    if (!requirement || !criterion)
      throw new Error(
        `Prepared analysis requires ${requirementId} and its acceptance condition.`,
      );
    return {
      journeyId,
      name: requirement.title,
      actor,
      trigger: criterion.given ?? criterion.statement,
      steps,
      outcome: criterion.then ?? criterion.statement,
      sourceReferences: structuredClone(requirement.sourceReferences),
    };
  });
}

/** Align only a newly created example; saved versions and source text stay intact. */
export function prepareAnalysisExampleDocument(
  document: PRDDocument,
  sources: SourceDocument[],
): PRDDocument {
  const copy = structuredClone(document);
  const es = copy.language === "Spanish";
  const t = (en: string, spanish: string) => (es ? spanish : en);
  // The generic training fixture deliberately includes an unsupported reminder.
  // This complete prepared example instead uses the existing operations case;
  // the reminder remains an open scope question, never a fabricated requirement.
  const operationsReferences = [
    "A failed or indeterminate control must route to an authorized human queue. It must never become an automatic approval.",
    "A human-review case appears in Mesa Operativa PyME within 5 minutes and no approval is recorded.",
  ].flatMap((snippet) => {
    const matches = sources
      .filter((source) => source.included)
      .flatMap((source) =>
        source.chunks
          .filter((chunk) => chunk.text.includes(snippet))
          .map((chunk) => ({ source, chunk })),
      );
    const match = matches.length === 1 ? matches[0] : undefined;
    return match
      ? [
          {
            documentId: match.source.documentId,
            chunkId: match.chunk.chunkId,
            pageNumber: match.chunk.pageNumber,
            sectionHeading: match.chunk.sectionHeading,
            shortEvidenceSnippet: snippet,
            sourceAuthority: match.source.authority,
          },
        ]
      : [];
  });
  copy.requirements = copy.requirements.map((requirement) =>
    requirement.requirementId === "REQ-FUN-004"
      ? {
          ...requirement,
          title: t(
            "Route exceptions to human operations",
            "Canalizar excepciones a operaciones humanas",
          ),
          requirementStatement: t(
            "The solution must route a failed or indeterminate control to an authorized human queue. An indeterminate verification creates a case in Mesa Operativa PyME within 5 minutes without recording an automatic approval.",
            "La solución debe canalizar un control fallido o indeterminado a una cola humana autorizada. Una verificación indeterminada crea un caso en Mesa Operativa PyME en un máximo de 5 minutos, sin registrar una aprobación automática.",
          ),
          rationale: t(
            "The pilot controls and operations scenario AT-04 require traceable human handling of indeterminate verification.",
            "Los controles del piloto y el escenario operativo AT-04 requieren atención humana trazable para una verificación indeterminada.",
          ),
          status: "Proposed" as const,
          sourceReferences:
            operationsReferences.length === 2 ? operationsReferences : [],
          inference: operationsReferences.length !== 2,
          confidenceLabel:
            operationsReferences.length === 2
              ? ("High" as const)
              : ("Low" as const),
          openQuestions: [],
          proposedJiraGrouping: t(
            "Human exception routing",
            "Canalización humana de excepciones",
          ),
          acceptanceCriteria: requirement.acceptanceCriteria.map(
            (criterion) => ({
              ...criterion,
              statement: t(
                "Given an indeterminate verification outcome, when the control is processed, then a human-review case appears in Mesa Operativa PyME within 5 minutes and no approval is recorded.",
                "Dado un resultado de verificación indeterminado, cuando se procesa el control, entonces aparece un caso de revisión humana en Mesa Operativa PyME en un máximo de 5 minutos y no se registra ninguna aprobación.",
              ),
              given: t(
                "An indeterminate verification outcome",
                "Un resultado de verificación indeterminado",
              ),
              when: t("The control is processed", "Se procesa el control"),
              then: t(
                "A human-review case appears in Mesa Operativa PyME within 5 minutes and no approval is recorded",
                "Aparece un caso de revisión humana en Mesa Operativa PyME en un máximo de 5 minutos y no se registra ninguna aprobación",
              ),
            }),
          ),
        }
      : requirement,
  );
  copy.userJourneys = preparedAnalysisJourneys(copy);
  const riskCopy: Record<
    string,
    { title: string; description: string; mitigation?: string }
  > = {
    "risk-retention": {
      title: t(
        "Unresolved dossier lifecycle",
        "Ciclo de vida del expediente sin resolver",
      ),
      description: t(
        "The start of the 30-day document reuse window and the deletion deadline for temporary working copies need one documented owner decision.",
        "El inicio del plazo de reutilización documental de 30 días y el plazo de eliminación de las copias temporales necesitan una decisión documentada del responsable.",
      ),
      mitigation: t(
        "Record the lifecycle decision with its source basis before release; keep reuse, working copies and audit metadata distinct.",
        "Registrar la decisión de ciclo de vida con su fundamento antes del lanzamiento; distinguir reutilización, copias temporales y metadatos de auditoría.",
      ),
    },
    "risk-evidence": {
      title: t(
        "Incomplete dossier evidence",
        "Evidencia del expediente incompleta",
      ),
      description: t(
        "Missing document-state metadata could prevent reconstruction of a dossier decision.",
        "La ausencia de metadatos de estado documental podría impedir reconstruir una decisión del expediente.",
      ),
    },
    "risk-access": {
      title: t(
        "Unauthorized document access",
        "Acceso documental no autorizado",
      ),
      description: t(
        "Excessive access could expose applicant documents and their history.",
        "Un acceso excesivo podría exponer los documentos del solicitante y su historial.",
      ),
    },
    "risk-logging": {
      title: t(
        "Sensitive data in operational logs",
        "Datos sensibles en registros operativos",
      ),
      description: t(
        "Diagnostic logging could copy document content, raw tax identifiers, tokens or signed storage links.",
        "Los registros de diagnóstico podrían copiar contenido documental, identificadores fiscales sin enmascarar, tokens o enlaces de almacenamiento firmados.",
      ),
    },
  };
  copy.risks = copy.risks.map((risk) => ({
    ...risk,
    ...riskCopy[risk.riskId],
  }));
  copy.openQuestions = copy.openQuestions.map((question) => ({
    ...question,
    ...(question.openQuestionId === "oq-retention"
      ? {
          question: t(
            "Which event starts the 30-day reuse window, and when must temporary working copies be deleted after a final application decision?",
            "¿Qué evento inicia el plazo de reutilización de 30 días y cuándo deben eliminarse las copias temporales tras una decisión final sobre la solicitud?",
          ),
        }
      : {}),
    ...(question.openQuestionId === "oq-notification"
      ? {
          affectedRequirementIds: [],
          question: t(
            "Should the pilot include a reminder before reusable documents expire? No included source requires this proposal.",
            "¿Debe el piloto incluir un recordatorio antes de que venzan los documentos reutilizables? Ninguna fuente incluida exige esta propuesta.",
          ),
        }
      : {}),
  }));
  const evidenceRequirement = copy.requirements.find(
    (item) => item.requirementId === "REQ-DAT-001",
  );
  if (!evidenceRequirement)
    throw new Error("Prepared analysis requires REQ-DAT-001.");
  copy.decisions = copy.decisions.map((decision) =>
    decision.decisionId === "decision-event-history"
      ? {
          ...decision,
          title: t(
            "Attributable dossier-state evidence",
            "Evidencia atribuible del estado del expediente",
          ),
          decision: evidenceRequirement.requirementStatement,
          rationale: evidenceRequirement.rationale,
          sourceReferences: structuredClone(
            evidenceRequirement.sourceReferences,
          ),
        }
      : decision,
  );
  return copy;
}
