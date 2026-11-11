import { isActorRole, roleLabel } from "@/lib/bbva-roles";
import type {
  AuditEvent,
  CanonicalProject,
  DecisionKind,
  DecisionStage,
  DecisionTrace,
} from "@/lib/schemas";
import type {
  InterfaceLanguage,
  TraceabilityTarget,
} from "@/lib/ux/traceability";

const local = (language: InterfaceLanguage, en: string, es: string) =>
  language === "es" ? es : en;
export const decisionKindLabels: Record<DecisionKind, [string, string]> = {
  "clarification-answer": ["Clarification answer", "Respuesta de aclaración"],
  "clarification-defer": ["Clarification deferred", "Aclaración aplazada"],
  "conflict-resolution": ["Conflict resolution", "Resolución de conflicto"],
  "draft-authorization": ["Permission to draft", "Permiso para redactar"],
  "scope-change": ["Scope change", "Cambio de alcance"],
  "source-change": ["Source change", "Cambio de fuentes"],
  "requirement-edit": ["Document edit", "Edición del documento"],
  proposal: ["AI proposal", "Propuesta de IA"],
  "proposal-acceptance": [
    "Explicit proposal acceptance",
    "Aceptación explícita de propuesta",
  ],
  "finding-decision": ["Finding decision", "Decisión sobre un hallazgo"],
  approval: ["Human approval", "Aprobación humana"],
  "new-version": ["New version", "Nueva versión"],
  "project-created": ["Project created", "Creación del proyecto"],
  "document-language": ["Document language", "Idioma del documento"],
  "stakeholder-input": [
    "Participant contribution",
    "Aportación de participante",
  ],
  feedback: ["Document feedback", "Comentario del documento"],
  reset: ["Demonstration reset", "Restablecimiento de demostración"],
  "workflow-operation": ["Workflow operation", "Operación del flujo"],
};
export const decisionStageLabels: Record<DecisionStage, [string, string]> = {
  discovery: ["Discovery", "Descubrimiento"],
  drafting: ["Drafting", "Redacción"],
  quality: ["Quality review", "Revisión de calidad"],
  approval: ["Human approval", "Aprobación humana"],
  export: ["Export", "Exportación"],
};
export const decisionLabel = (
  kind: DecisionKind | undefined,
  language: InterfaceLanguage,
) =>
  kind
    ? decisionKindLabels[kind][language === "es" ? 1 : 0]
    : local(language, "Historical event", "Evento histórico");
export const decisionStageLabel = (
  stage: DecisionStage | undefined,
  language: InterfaceLanguage,
) =>
  stage
    ? decisionStageLabels[stage][language === "es" ? 1 : 0]
    : local(language, "Not recorded", "No registrado");

/** Only an explicitly recorded name is a name. IDs and role selections are not identities. */
export function recordedActorName(event: AuditEvent): string | null {
  const recorded = event.actorDisplayName ?? event.metadata.actorDisplayName;
  return typeof recorded === "string" &&
    recorded.trim() &&
    !isActorRole(recorded.trim())
    ? recorded.trim()
    : null;
}
export function recordedVersionActor(
  events: readonly AuditEvent[],
  version: CanonicalProject["prdVersions"][number],
): string | null {
  const event = events.find(
    (entry) =>
      entry.decision?.kind !== "feedback" &&
      ((entry.decision &&
        ["requirement-edit", "approval", "workflow-operation"].includes(
          entry.decision.kind,
        ) &&
        entry.decision.items.some(
          (item) => item.kind === "version" && item.id === version.versionId,
        )) ||
        (entry.timestamp === version.timestamp &&
          entry.relatedArtifactVersion === version.version)),
  );
  return event ? recordedActorName(event) : null;
}
export function decisionAuthorLabel(
  event: AuditEvent,
  language: InterfaceLanguage,
): string {
  const name =
    recordedActorName(event) ??
    local(language, "Not recorded", "No registrado");
  return event.actorRole ? `${name} / ${roleLabel(event.actorRole)}` : name;
}
export function decisionIdentityLabel(
  event: AuditEvent,
  language: InterfaceLanguage,
): string {
  switch (event.identityKind) {
    case "authenticated":
      return local(language, "Authenticated identity", "Identidad autenticada");
    case "local-declared":
      return local(
        language,
        "Locally declared identity",
        "Identidad local declarada",
      );
    case "system":
      return local(language, "System", "Sistema");
    case "model":
      return local(language, "Model", "Modelo");
    default:
      return local(
        language,
        "Identity verification not recorded",
        "Verificación de identidad no registrada",
      );
  }
}
export type DecisionFilters = {
  author: string;
  stage: string;
  kind: string;
  from: string;
  to: string;
  version: string;
};
export const emptyDecisionFilters: DecisionFilters = {
  author: "",
  stage: "",
  kind: "",
  from: "",
  to: "",
  version: "",
};
export function decisionAuthorKey(event: AuditEvent): string {
  // Historical names/roles are deliberately part of the grouping; a later profile change must not rewrite them.
  return JSON.stringify([
    event.actorType,
    event.actorId,
    recordedActorName(event),
    event.actorRole ?? null,
  ]);
}
export function decisionVersion(event: AuditEvent): string | null {
  return event.decision?.documentVersion ?? event.relatedArtifactVersion;
}
/** One decision can have transition/detail companion events. Keep those in the full audit only. */
export function decisionTimelineEvents(
  events: readonly AuditEvent[],
): AuditEvent[] {
  const groups = new Set(
    events
      .filter((event) => event.decision)
      .map((event) => JSON.stringify([event.runId, event.correlationId])),
  );
  return events.filter(
    (event) =>
      event.decision ||
      !groups.has(JSON.stringify([event.runId, event.correlationId])),
  );
}
export function filterDecisionHistory(
  events: readonly AuditEvent[],
  filters: DecisionFilters,
): AuditEvent[] {
  return events
    .filter((event) => {
      const date = new Date(event.timestamp).toISOString().slice(0, 10);
      return (
        (!filters.author || decisionAuthorKey(event) === filters.author) &&
        (!filters.stage || event.decision?.stage === filters.stage) &&
        (!filters.kind ||
          (event.decision?.kind ?? "legacy") === filters.kind) &&
        (!filters.from || date >= filters.from) &&
        (!filters.to || date <= filters.to) &&
        (!filters.version || decisionVersion(event) === filters.version)
      );
    })
    .sort(
      (a, b) =>
        b.timestamp.localeCompare(a.timestamp) ||
        a.eventId.localeCompare(b.eventId),
    );
}
export function supersedingDecision(
  events: readonly AuditEvent[],
  eventId: string,
): AuditEvent | undefined {
  return events.find((event) => event.decision?.supersedesEventId === eventId);
}
export function currentDecisionTarget(
  project: CanonicalProject,
  item: DecisionTrace["items"][number],
): TraceabilityTarget | null {
  switch (item.kind) {
    case "document":
      return project.prd?.documentId === item.id ? { kind: "section" } : null;
    case "feedback": {
      const feedback = project.draftFeedback.find(
        (entry) => entry.feedbackId === item.id,
      );
      return feedback?.sectionId &&
        project.prd?.sections.some(
          (entry) => entry.sectionId === feedback.sectionId,
        )
        ? { kind: "section", id: feedback.sectionId }
        : null;
    }
    case "approval":
      return project.prd?.approval?.approvalId === item.id
        ? { kind: "quality" }
        : null;
    case "source":
      return project.sources.some((source) => source.documentId === item.id)
        ? { kind: "source", id: item.id }
        : null;
    case "question":
      return project.clarificationQuestions.some(
        (question) => question.questionId === item.id,
      )
        ? { kind: "question", id: item.id }
        : null;
    case "blocker": {
      const blocker = project.intakeBlockers.find(
        (entry) => entry.blockerId === item.id,
      );
      return blocker ? { kind: "question", id: blocker.questionId } : null;
    }
    case "requirement":
      return project.prd?.requirements.some(
        (entry) => entry.requirementId === item.id,
      )
        ? { kind: "requirement", id: item.id }
        : null;
    case "section":
      return project.prd?.sections.some((entry) => entry.sectionId === item.id)
        ? { kind: "section", id: item.id }
        : null;
    case "finding":
      return project.reviewFindings.some((entry) => entry.findingId === item.id)
        ? { kind: "finding", id: item.id }
        : null;
    case "stakeholder":
      return project.stakeholderInputs.some(
        (entry) => entry.stakeholderId === item.id,
      )
        ? { kind: "stakeholder", id: item.id }
        : null;
    default:
      return null;
  }
}
export type SnapshotField = { label: string; value: string };
/** Read only relevant canonical fields; no metadata dump and no accidental source body disclosure. */
export function decisionSnapshotFields(
  project: CanonicalProject,
  items: DecisionTrace["items"],
  language: InterfaceLanguage,
): SnapshotField[] {
  const fields: SnapshotField[] = [];
  const add = (label: string, value: string | null | undefined) => {
    fields.push({
      label,
      value: value?.trim() || local(language, "Not recorded", "No registrado"),
    });
  };
  const addDocument = (document: CanonicalProject["prd"]) => {
    add(local(language, "Document", "Documento"), document?.title);
    if (!document) return;
    add(
      local(language, "Document identifier", "Identificador del documento"),
      document.documentId,
    );
    add(local(language, "Version", "Versión"), document.version);
    const status = {
      Draft: ["Draft", "Borrador"],
      "Human review required": [
        "Human review required",
        "Requiere revisión humana",
      ],
      Approved: ["Approved", "Aprobado"],
      Blocked: ["Blocked", "Bloqueado"],
    };
    add(
      local(language, "Status", "Estado"),
      status[document.status][language === "es" ? 1 : 0],
    );
    const approval = document.approval;
    add(
      local(language, "Approval identifier", "Identificador de aprobación"),
      approval?.approvalId,
    );
    add(
      local(language, "Approver name", "Nombre de quien aprobó"),
      approval?.actorDisplayName && !isActorRole(approval.actorDisplayName)
        ? approval.actorDisplayName
        : null,
    );
    add(
      local(language, "Recorded approval role", "Rol registrado de aprobación"),
      approval?.persona,
    );
    add(
      local(language, "Approval date", "Fecha de aprobación"),
      approval?.approvedAt
        ? new Date(approval.approvedAt).toLocaleString(language)
        : null,
    );
    add(
      local(language, "Approval rationale", "Motivo de aprobación"),
      approval?.rationale,
    );
  };
  for (const item of items) {
    switch (item.kind) {
      case "document":
        addDocument(project.prd?.documentId === item.id ? project.prd : null);
        break;
      case "project":
        add(local(language, "Project", "Proyecto"), project.metadata.name);
        add(local(language, "Scope", "Alcance"), project.metadata.scopeNotes);
        add(local(language, "Context", "Contexto"), project.metadata.notes);
        break;
      case "source": {
        const source = project.sources.find(
          (entry) => entry.documentId === item.id,
        );
        add(item.id, source?.filename);
        if (source) {
          add(
            local(language, "Included", "Incluida"),
            source.included
              ? local(language, "Yes", "Sí")
              : local(language, "No", "No"),
          );
          add(
            local(language, "Content hash", "Huella del contenido"),
            source.checksum,
          );
        }
        break;
      }
      case "question": {
        const question = project.clarificationQuestions.find(
          (entry) => entry.questionId === item.id,
        );
        add(item.id, question?.question);
        const answers = project.clarificationAnswers.filter(
          (answer) => answer.questionId === item.id,
        );
        add(
          local(language, "Recorded answer", "Respuesta registrada"),
          answers.map((answer) => answer.response).join("\n\n"),
        );
        break;
      }
      case "blocker": {
        const blocker = project.intakeBlockers.find(
          (entry) => entry.blockerId === item.id,
        );
        add(item.id, blocker?.description);
        add(
          local(language, "Resolution", "Resolución"),
          blocker?.resolutions
            .map((resolution) => resolution.response)
            .join("\n\n"),
        );
        break;
      }
      case "section": {
        const section = project.prd?.sections.find(
          (entry) => entry.sectionId === item.id,
        );
        add(
          `${item.id}${section ? ` / ${section.title}` : ""}`,
          section?.content,
        );
        break;
      }
      case "requirement": {
        const requirement = project.prd?.requirements.find(
          (entry) => entry.requirementId === item.id,
        );
        add(
          `${item.id}${requirement ? ` / ${requirement.title}` : ""}`,
          requirement?.requirementStatement,
        );
        if (requirement)
          add(
            local(language, "Acceptance criteria", "Criterios de aceptación"),
            requirement.acceptanceCriteria
              .map(
                (criterion) =>
                  `${criterion.criterionId}: ${criterion.statement}`,
              )
              .join("\n"),
          );
        break;
      }
      case "finding": {
        const finding = project.reviewFindings.find(
          (entry) => entry.findingId === item.id,
        );
        add(item.id, finding?.explanation);
        if (finding) {
          const labels = {
            Open: ["Open", "Abierto"],
            Accepted: ["Accepted", "Aceptado"],
            Resolved: ["Resolved", "Resuelto"],
            Rejected: ["Rejected", "Rechazado"],
            Overridden: ["Overridden", "Excepción registrada"],
          };
          add(
            local(language, "Finding status", "Estado del hallazgo"),
            labels[finding.status][language === "es" ? 1 : 0],
          );
        }
        break;
      }
      case "stakeholder": {
        const stakeholder = project.stakeholderInputs.find(
          (entry) => entry.stakeholderId === item.id,
        );
        add(item.id, stakeholder?.name);
        add(
          local(language, "Contribution", "Aportación"),
          stakeholder?.response,
        );
        break;
      }
      case "feedback":
        add(
          item.id,
          project.draftFeedback.find((entry) => entry.feedbackId === item.id)
            ?.comment,
        );
        break;
      case "approval":
        add(
          item.id,
          project.approvals.find((entry) => entry.approvalId === item.id)
            ?.rationale,
        );
        break;
      case "version": {
        const version = project.prdVersions.find(
          (entry) => entry.versionId === item.id,
        );
        add(
          item.id,
          version ? `v${version.version}: ${version.changeReason}` : null,
        );
        if (version) {
          addDocument(version.snapshot);
          const feedback = project.draftFeedback.filter(
            (entry) => entry.versionId === version.versionId,
          );
          for (const entry of feedback)
            add(
              `${local(language, "Feedback", "Comentario")} / ${entry.feedbackId}`,
              entry.comment,
            );
        }
        break;
      }
    }
  }
  if (!fields.length)
    add(
      local(language, "Document version", "Versión documental"),
      project.prd?.version,
    );
  return fields;
}
