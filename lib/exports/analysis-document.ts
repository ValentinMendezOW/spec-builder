import { artifactLabel } from "@/lib/product-scope";
import type { CanonicalProject, SourceReference } from "@/lib/schemas";
import { interfaceText } from "@/lib/ux/interface-copy";

/** One deterministic content stream feeds both downloadable representations. */
export interface AnalysisBlock {
  kind: "title" | "heading" | "subheading" | "paragraph" | "quote" | "record";
  text: string;
  rows?: Array<{ label: string; value: string }>;
}

export interface AnalysisDocument {
  title: string;
  language: "English" | "Spanish";
  projectId: string;
  documentId: string;
  version: string;
  updatedAt: string;
  blocks: AnalysisBlock[];
}

/** No archive, prior version, model request or project mutation belongs here. */
export function composeAnalysisDocument(
  project: CanonicalProject,
): AnalysisDocument {
  const prd = project.prd;
  if (!prd)
    throw new Error("A canonical document is required for analysis export.");
  const es = prd.language === "Spanish";
  const t = (en: string, spanish: string) => (es ? spanish : en);
  const absent = t(
    "Not recorded in the current cycle.",
    "No registrado en el ciclo actual.",
  );
  const blocks: AnalysisBlock[] = [];
  const add = (kind: AnalysisBlock["kind"], text: string) => {
    blocks.push({ kind, text: text.trim() || absent });
  };
  const field = (
    en: string,
    spanish: string,
    value: string | null | undefined,
  ) => add("paragraph", `${t(en, spanish)}: ${value?.trim() || absent}`);
  const record = (rows: Array<[string, string, string | null | undefined]>) => {
    const values = rows.map(([en, spanish, value]) => ({
      label: t(en, spanish),
      value: value?.trim() || absent,
    }));
    blocks.push({
      kind: "record",
      rows: values,
      text: values.map(({ label, value }) => `${label}: ${value}`).join("\n"),
    });
  };
  const state = (value: string) => {
    if (!es) return value;
    const labels: Record<string, string> = {
      English: "Inglés",
      Spanish: "Español",
      Draft: "Borrador",
      Approved: "Aprobado",
      "Human review required": "Requiere revisión humana",
      Blocked: "Bloqueado",
      Confirmed: "Confirmado",
      Proposed: "Propuesto",
      Unresolved: "Sin resolver",
      Rejected: "Rechazado",
      Open: "Abierto",
      Answered: "Respondido",
      Deferred: "Aplazado",
      "Not applicable": "No aplica",
      "Continue with assumption": "Continuar con supuesto",
      Pending: "Pendiente",
      Contributed: "Aportación registrada",
      "Not required": "No requerido",
      "In progress": "En curso",
      Resolved: "Resuelto",
      "Accepted risk": "Riesgo aceptado",
      Accepted: "Aceptado",
      Mitigated: "Mitigado",
      Closed: "Cerrado",
      Superseded: "Sustituido",
      Overridden: "Excepción autorizada",
      Critical: "Crítica",
      High: "Alta",
      Medium: "Media",
      Low: "Baja",
      Authoritative: "Autoritativa",
      Supporting: "De apoyo",
      "Historical example only": "Solo ejemplo histórico",
      Unverified: "Sin verificar",
      "Not approved": "No aprobado",
      "Partially approved": "Aprobado parcialmente",
      "Needs review": "Requiere revisión",
      Reviewed: "Revisado",
      Deterministic: "Determinista",
      "Model review": "Revisión del modelo",
      "Human review": "Revisión humana",
      Good: "Adecuado",
      Attention: "Requiere atención",
      "Very good": "Muy bueno",
      "To be improved": "Por mejorar",
    };
    return labels[value] ?? interfaceText("es", value);
  };
  const allReferences = new Map<string, SourceReference>();
  const references = (refs: SourceReference[]) => {
    if (!refs.length) {
      add(
        "paragraph",
        t(
          "Evidence: no source reference recorded.",
          "Evidencia: no hay una referencia de fuente registrada.",
        ),
      );
      return;
    }
    for (const ref of refs) {
      const source = project.sources.find(
        (item) => item.documentId === ref.documentId,
      );
      const key = JSON.stringify(ref);
      allReferences.set(key, ref);
      add(
        "paragraph",
        `${t("Source", "Fuente")}: ${ref.documentId} / ${ref.chunkId}${source ? ` / ${source.filename}` : ""}${ref.pageNumber ? ` / ${t("page", "página")} ${ref.pageNumber}` : ""}${ref.sectionHeading ? ` / ${ref.sectionHeading}` : ""}. ${t("Recorded authority", "Autoridad registrada")}: ${state(ref.sourceAuthority)}.`,
      );
      add(
        "quote",
        `${t("Original quotation", "Cita original")}: ${ref.shortEvidenceSnippet}`,
      );
      if (
        !source ||
        !source.chunks.some(
          (chunk) =>
            chunk.chunkId === ref.chunkId &&
            chunk.text.includes(ref.shortEvidenceSnippet),
        )
      ) {
        add(
          "paragraph",
          t(
            "Limitation: the literal quotation could not be verified against the current source record.",
            "Limitación: la cita literal no pudo verificarse contra el registro actual de la fuente.",
          ),
        );
      }
    }
  };
  const sections = (ids: string[]) => {
    const selected = prd.sections.filter((section) =>
      ids.includes(section.sectionId),
    );
    if (!selected.length)
      add(
        "paragraph",
        t(
          "No narrative section is recorded for this topic.",
          "No hay una sección narrativa registrada para este tema.",
        ),
      );
    for (const section of [...selected].sort((a, b) => a.order - b.order)) {
      // Section headings are stored document content, not interface labels.
      add("subheading", `${section.sectionId} / ${section.title}`);
      add("paragraph", section.content || absent);
      references(section.sourceReferences);
    }
  };
  const title = t("Analysis Document", "Documento de Análisis");
  add("title", title);
  if (project.metadata.demoMode)
    add(
      "paragraph",
      t(
        "Demo example / Synthetic content for presentation. This is not a real bank initiative or an official analysis template.",
        "Ejemplo de demo / Contenido ficticio para la presentación. No es una iniciativa real del banco ni una plantilla oficial de análisis.",
      ),
    );
  add(
    "paragraph",
    t(
      "Functional handoff for requirements evaluation and solution design. This document consolidates the current canonical record; it is not a validated official bank template or a technical feasibility approval.",
      "Traspaso funcional para la evaluación de requerimientos y el diseño de la solución. Este documento consolida el registro canónico actual; no es una plantilla oficial del banco validada ni una aprobación de viabilidad técnica.",
    ),
  );
  add(
    "heading",
    t(
      "Document control and source version",
      "Control del documento y versión de origen",
    ),
  );
  record([
    ["Project", "Proyecto", project.metadata.name],
    ["Project ID", "ID del proyecto", project.metadata.projectId],
    ["Product", "Producto", project.metadata.product],
    ["Business domain", "Dominio de negocio", project.metadata.businessDomain],
    [
      `Source ${artifactLabel}`,
      `${artifactLabel} de origen`,
      `${prd.documentId} / ${prd.version}`,
    ],
    ["Document language", "Idioma documental", state(prd.language)],
    [
      "Source document status",
      "Estado del documento de origen",
      state(prd.status),
    ],
    ["Updated", "Actualizado", prd.updatedAt],
    [
      "Business owner",
      "Responsable de negocio",
      project.metadata.businessOwner,
    ],
    ["Product Owner", "Product Owner", project.metadata.productOwner],
    ["Target release", "Entrega prevista", project.metadata.targetRelease],
  ]);
  if (prd.approval) {
    field(
      "Recorded human approval",
      "Aprobación humana registrada",
      `${prd.approval.approvalId} / ${prd.approval.actorDisplayName} / ${state(prd.approval.persona)} / ${prd.approval.approvedAt}`,
    );
    field(
      "Approval rationale",
      "Fundamento de la aprobación",
      prd.approval.rationale,
    );
  } else field("Recorded human approval", "Aprobación humana registrada", null);
  add(
    "paragraph",
    t(
      "A score or a registered role does not establish specialist participation or replace the recorded human approval.",
      "Una puntuación o un rol registrado no acredita la participación de un especialista ni sustituye la aprobación humana registrada.",
    ),
  );

  add(
    "heading",
    t("Business problem and objectives", "Problema de negocio y objetivos"),
  );
  sections(["executive-summary"]);
  if (project.metadata.notes)
    field(
      "Original project input",
      "Aportación original del proyecto",
      project.metadata.notes,
    );
  sections([
    "business-problem-and-rationale",
    "problem-statement",
    "opportunity-and-business-rationale",
    "current-state",
  ]);
  for (const objective of prd.objectives) {
    add("subheading", objective.objectiveId);
    add("paragraph", objective.statement);
    field(
      "Recorded success measure",
      "Medida de éxito registrada",
      objective.successMeasure,
    );
    references(objective.sourceReferences);
  }
  sections([
    "objectives-and-success-measures",
    "objectives-and-measurable-outcomes",
  ]);

  add("heading", t("Scope and exclusions", "Alcance y exclusiones"));
  sections([
    "scope",
    "in-scope-items",
    "out-of-scope",
    "out-of-scope-items",
    "non-goals",
  ]);
  field(
    "Registered audience and segments",
    "Usuarios y segmentos registrados",
    project.metadata.targetAudience.join("; "),
  );
  if (project.metadata.scopeNotes)
    field(
      "Original human scope input",
      "Aportación humana original sobre alcance",
      project.metadata.scopeNotes,
    );

  add(
    "heading",
    t("Actors and functional use cases", "Actores y casos de uso funcionales"),
  );
  sections([
    "business-actors",
    "personas-or-user-groups",
    "stakeholders-and-signoff",
    "stakeholders-and-responsibilities",
  ]);
  for (const actor of prd.stakeholders) {
    add("subheading", `${actor.stakeholderId} / ${actor.name}`);
    field("Role", "Rol", actor.role);
    field(
      "Responsibilities",
      "Responsabilidades",
      actor.responsibilities.join("; "),
    );
    field(
      "Recorded decision authority",
      "Autoridad de decisión registrada",
      actor.decisionAuthority,
    );
  }
  if (!prd.stakeholders.length)
    add(
      "paragraph",
      t(
        "No structured document actors are recorded.",
        "No hay actores estructurados registrados en el documento.",
      ),
    );
  add(
    "paragraph",
    t(
      "The following use cases reproduce recorded journeys. No additional actors, preconditions or exception paths are inferred.",
      "Los siguientes casos de uso reproducen los recorridos registrados. No se infieren actores, precondiciones ni caminos de excepción adicionales.",
    ),
  );
  for (const journey of prd.userJourneys) {
    add("subheading", `${journey.journeyId} / ${journey.name}`);
    record([
      [
        "Functional use case",
        "Caso de uso funcional",
        `${journey.journeyId} / ${journey.name}`,
      ],
      ["Actor", "Actor", journey.actor],
      ["Trigger", "Disparador", journey.trigger],
      [
        "Recorded flow",
        "Flujo registrado",
        journey.steps.map((step, index) => `${index + 1}. ${step}`).join("\n"),
      ],
      ["Expected outcome", "Resultado esperado", journey.outcome],
    ]);
    references(journey.sourceReferences);
  }
  if (!prd.userJourneys.length)
    add(
      "paragraph",
      t(
        "No structured functional use case is recorded.",
        "No hay casos de uso funcionales estructurados registrados.",
      ),
    );
  sections(["business-process-journeys", "user-journeys"]);
  add(
    "heading",
    t("Business rules and exceptions", "Reglas de negocio y excepciones"),
  );
  sections(["business-rules"]);

  add(
    "heading",
    t(
      "Information common to functional use cases",
      "Información común a los casos de uso funcionales",
    ),
  );
  sections([
    "service-requirements",
    "non-functional-requirements",
    "data-requirements",
    "security-privacy-regulatory-controls",
    "security-and-compliance",
  ]);

  add(
    "heading",
    t(
      "Requirements and acceptance references",
      "Requerimientos y referencias de aceptación",
    ),
  );
  if (!prd.requirements.length) add("paragraph", absent);
  for (const requirement of prd.requirements) {
    add("subheading", `${requirement.requirementId} / ${requirement.title}`);
    field("Category", "Categoría", state(requirement.category));
    field(
      "State and priority",
      "Estado y prioridad",
      `${state(requirement.status)} / ${state(requirement.priority)}`,
    );
    field("Owner", "Responsable", requirement.owner);
    field(
      "Evidence classification",
      "Clasificación de evidencia",
      requirement.inference
        ? t(
            "Inferred / requires confirmation",
            "Inferido / requiere confirmación",
          )
        : requirement.sourceReferences.length
          ? t(
              "Recorded source references / see literal evidence",
              "Referencias registradas / consulta la evidencia literal",
            )
          : t(
              "Unsupported / no source reference",
              "Sin respaldo / sin referencia de fuente",
            ),
    );
    add("paragraph", requirement.requirementStatement);
    field("Rationale", "Fundamento", requirement.rationale);
    field(
      "Document sections",
      "Secciones del documento",
      prd.sections
        .filter((section) =>
          section.requirementIds.includes(requirement.requirementId),
        )
        .map((section) => section.sectionId)
        .join(", "),
    );
    field(
      "Linked dependencies",
      "Dependencias vinculadas",
      requirement.dependencies.join(", "),
    );
    field(
      "Linked risks",
      "Riesgos vinculados",
      requirement.relatedRisks.join(", "),
    );
    field(
      "Linked questions",
      "Preguntas vinculadas",
      requirement.openQuestions.join(", "),
    );
    if (!requirement.acceptanceCriteria.length)
      field("Acceptance criteria", "Criterios de aceptación", null);
    for (const criterion of requirement.acceptanceCriteria) {
      add(
        "paragraph",
        `${criterion.criterionId} / ${state(criterion.reviewStatus)}: ${criterion.statement}`,
      );
      if (criterion.given) field("Given", "Dado", criterion.given);
      if (criterion.when) field("When", "Cuando", criterion.when);
      if (criterion.then) field("Then", "Entonces", criterion.then);
    }
    references(requirement.sourceReferences);
  }

  add(
    "heading",
    t(
      "Clarifications and human contributions",
      "Aclaraciones y aportaciones humanas",
    ),
  );
  add(
    "paragraph",
    t(
      "The wording below is preserved as recorded. A response or role selection is not a separate approval.",
      "La redacción se conserva tal como fue registrada. Una respuesta o la selección de un rol no constituye otra aprobación.",
    ),
  );
  if (
    !project.clarificationQuestions.length &&
    !project.stakeholderInputs.length
  )
    add("paragraph", absent);
  for (const question of project.clarificationQuestions) {
    add("subheading", `${question.questionId} / ${state(question.status)}`);
    add("paragraph", question.question);
    field("Why it matters", "Por qué importa", question.rationale);
    field("Assigned role", "Rol asignado", state(question.targetRole));
    field(
      "Registered participant",
      "Participante registrado",
      project.stakeholderInputs.find(
        (person) => person.stakeholderId === question.stakeholderId,
      )?.name,
    );
    field(
      "Affected requirement",
      "Requerimiento afectado",
      question.affectedRequirementId,
    );
    const answers = project.clarificationAnswers.filter(
      (answer) => answer.questionId === question.questionId,
    );
    if (!answers.length) field("Human response", "Respuesta humana", null);
    for (const answer of answers) {
      field(
        "Human response",
        "Respuesta humana",
        `${answer.answerId} / ${answer.answeredBy} / ${answer.answeredAt} / ${state(answer.disposition)}`,
      );
      add("paragraph", answer.response || absent);
    }
    references(question.sourceReferences);
  }
  for (const person of project.stakeholderInputs) {
    add("subheading", `${person.stakeholderId} / ${person.name}`);
    field(
      "Registered role and participation",
      "Rol y participación registrados",
      `${state(person.targetRole)} / ${state(person.inputStatus)}`,
    );
    field("Human contribution", "Aportación humana", person.response);
  }

  add(
    "heading",
    t(
      "Decisions and documented rationale",
      "Decisiones y fundamentos documentados",
    ),
  );
  sections(["decision-log"]);
  if (!prd.decisions.length && !project.intakeBlockers.length)
    add("paragraph", absent);
  for (const decision of prd.decisions) {
    add("subheading", `${decision.decisionId} / ${decision.title}`);
    field("State", "Estado", state(decision.status));
    add("paragraph", decision.decision);
    field("Rationale", "Fundamento", decision.rationale);
    field(
      "Recorded decision maker",
      "Responsable registrado de la decisión",
      decision.decidedBy,
    );
    field(
      "Recorded decision date",
      "Fecha registrada de decisión",
      decision.decidedAt,
    );
    references(decision.sourceReferences);
  }
  for (const blocker of project.intakeBlockers) {
    add("subheading", `${blocker.blockerId} / ${state(blocker.status)}`);
    add("paragraph", blocker.description);
    field(
      "Question and responsible role",
      "Pregunta y rol responsable",
      `${blocker.questionId} / ${state(blocker.targetRole)}`,
    );
    for (const resolution of blocker.resolutions) {
      field(
        "Recorded human decision",
        "Decisión humana registrada",
        `${resolution.resolutionId} / ${resolution.actorDisplayName} / ${resolution.resolvedAt}`,
      );
      add("paragraph", resolution.response);
      field("Documented basis", "Fundamento documentado", resolution.evidence);
      references(resolution.sourceReferences);
    }
    references(blocker.sourceReferences);
  }
  if (project.intakeDraftOverride) {
    const override = project.intakeDraftOverride;
    field(
      "Exceptional permission to draft",
      "Autorización excepcional para redactar",
      `${override.overrideId} / ${override.actorDisplayName} / ${override.createdAt}`,
    );
    add("paragraph", override.rationale);
    field(
      "Related blockers",
      "Bloqueos relacionados",
      override.blockerIds.join(", "),
    );
    add(
      "paragraph",
      t(
        "Permission to draft did not resolve blockers or approve the document.",
        "La autorización para redactar no resolvió los bloqueos ni aprobó el documento.",
      ),
    );
  }

  add(
    "heading",
    t("Assumptions and pending questions", "Supuestos y preguntas pendientes"),
  );
  for (const confirmed of project.readiness?.confirmedInformation ?? [])
    field(
      "Reported confirmed information",
      "Información reportada como confirmada",
      confirmed,
    );
  sections([
    "assumptions",
    "assumptions-open-questions-decisions",
    "open-questions",
  ]);
  for (const assumption of project.readiness?.unsupportedAssumptions ?? [])
    field("Unconfirmed assumption", "Supuesto sin confirmar", assumption);
  for (const requirement of prd.requirements.filter((item) => item.inference))
    field(
      "Inferred requirement",
      "Requerimiento inferido",
      `${requirement.requirementId}: ${requirement.requirementStatement}`,
    );
  if (!prd.openQuestions.length)
    field("Document questions", "Preguntas del documento", null);
  for (const question of prd.openQuestions) {
    add("subheading", `${question.openQuestionId} / ${state(question.status)}`);
    add("paragraph", question.question);
    field("Owner", "Responsable", question.owner);
    field("Due date", "Fecha límite", question.dueDate);
    field("Recorded response", "Respuesta registrada", question.answer);
    field(
      "Affected requirements",
      "Requerimientos afectados",
      question.affectedRequirementIds.join(", "),
    );
  }
  for (const contradiction of project.readiness?.contradictions ?? [])
    field(
      "Reported source contradiction",
      "Contradicción reportada entre fuentes",
      contradiction,
    );
  for (const missing of project.readiness?.missingInformation ?? [])
    field(
      "Reported information gap",
      "Falta de información reportada",
      missing,
    );

  add("heading", t("Dependencies and risks", "Dependencias y riesgos"));
  sections([
    "dependencies-and-constraints",
    "dependencies",
    "constraints",
    "systems-and-integrations",
    "integration-requirements",
  ]);
  if (!prd.dependencies.length)
    field("Structured dependencies", "Dependencias estructuradas", null);
  for (const dependency of prd.dependencies) {
    add("subheading", `${dependency.dependencyId} / ${dependency.title}`);
    add("paragraph", dependency.description);
    field(
      "Owner and state",
      "Responsable y estado",
      `${dependency.owner || absent} / ${state(dependency.status)}`,
    );
    references(dependency.sourceReferences);
  }
  if (!prd.risks.length)
    field("Structured risks", "Riesgos estructurados", null);
  for (const risk of prd.risks) {
    add("subheading", `${risk.riskId} / ${risk.title}`);
    add("paragraph", risk.description);
    field(
      "Owner and state",
      "Responsable y estado",
      `${risk.owner || absent} / ${state(risk.status)}`,
    );
    field(
      "Likelihood and impact",
      "Probabilidad e impacto",
      `${state(risk.likelihood)} / ${state(risk.impact)}`,
    );
    field("Mitigation", "Mitigación", risk.mitigation);
  }
  sections(["risks-and-mitigations"]);

  add(
    "heading",
    t(
      "Quality findings and limitations",
      "Hallazgos de calidad y limitaciones",
    ),
  );
  if (project.qualityReport) {
    field(
      "Current quality report",
      "Reporte de calidad actual",
      `${project.qualityReport.reportId} / ${project.qualityReport.generatedAt}`,
    );
    field(
      "Recorded indicator",
      "Indicador registrado",
      `${project.qualityReport.compositePercent}%`,
    );
    add(
      "paragraph",
      t(
        "This export does not rerun or improve the quality assessment. The indicator is not approval evidence.",
        "Esta exportación no repite ni mejora la evaluación de calidad. El indicador no acredita una aprobación.",
      ),
    );
  } else field("Quality report", "Reporte de calidad", null);
  if (!project.reviewFindings.length)
    add(
      "paragraph",
      t(
        "No quality findings are recorded in the current cycle.",
        "No hay hallazgos de calidad registrados en el ciclo actual.",
      ),
    );
  for (const finding of project.reviewFindings) {
    add(
      "subheading",
      `${finding.findingId} / ${state(finding.severity)} / ${state(finding.status)}`,
    );
    field("Review origin", "Origen de la revisión", state(finding.source));
    add("paragraph", finding.explanation);
    field("Affected section", "Sección afectada", finding.affectedSection);
    field(
      "Affected requirements",
      "Requerimientos afectados",
      finding.affectedRequirementIds.join(", "),
    );
    field(
      "Proposed remediation",
      "Corrección propuesta",
      finding.proposedRemediation,
    );
    for (const evidence of finding.evidence)
      field(
        "Recorded review evidence",
        "Evidencia registrada de revisión",
        evidence,
      );
  }
  add(
    "paragraph",
    t(
      "Missing fields remain explicit. Recorded source support, human input, inference and pending issues are distinct. This document does not execute tests, select a GO/DEEP track, approve architecture or assert complete impact analysis.",
      "Los datos ausentes permanecen explícitos. Se distinguen el respaldo de fuentes, las aportaciones humanas, las inferencias y las cuestiones pendientes. Este documento no ejecuta pruebas, selecciona una ruta GO/DEEP, aprueba arquitectura ni afirma que el análisis de impacto esté completo.",
    ),
  );

  add(
    "heading",
    t("Source register for this cycle", "Registro de fuentes de este ciclo"),
  );
  const referencedIds = new Set([
    ...prd.sourceAppendix,
    ...[...allReferences.values()].map((ref) => ref.documentId),
  ]);
  if (!referencedIds.size) add("paragraph", absent);
  for (const documentId of referencedIds) {
    const source = project.sources.find(
      (item) => item.documentId === documentId,
    );
    add(
      "subheading",
      source ? `${documentId} / ${source.filename}` : documentId,
    );
    if (!source) {
      add(
        "paragraph",
        t(
          "Source record unavailable in the current cycle.",
          "El registro de la fuente no está disponible en el ciclo actual.",
        ),
      );
      continue;
    }
    field("Source checksum", "Huella de la fuente", source.checksum);
    field(
      "Registered authority",
      "Autoridad registrada",
      state(source.authority),
    );
    field(
      "Included in current sources",
      "Incluida entre las fuentes actuales",
      source.included ? t("Yes", "Sí") : t("No", "No"),
    );
    add(
      "paragraph",
      t(
        "Source authority is recorded metadata, not an additional approval.",
        "La autoridad de la fuente es un dato registrado, no una aprobación adicional.",
      ),
    );
  }
  let chapter = 0;
  return {
    title,
    language: prd.language,
    projectId: project.metadata.projectId,
    documentId: prd.documentId,
    version: prd.version,
    updatedAt: prd.updatedAt,
    blocks: blocks.map((block) =>
      block.kind === "heading"
        ? { ...block, text: `${++chapter}. ${block.text}` }
        : block,
    ),
  };
}

export function analysisDocumentText(document: AnalysisDocument): string {
  return document.blocks.map((block) => block.text).join("\n\n");
}
