import { createDemoProject } from "@/fixtures/demo-project";
import {
  PRDDocumentSchema,
  type PRDDocument,
  type Requirement,
} from "@/lib/schemas";

// Authored Spanish demo content, not a translation of saved documents or source
// evidence. Stable IDs, canonical enum values and literal citations come from the
// frozen fixture so both languages exercise the same workflow and review gaps.
const sections: Record<string, { title: string; content: string }> = {
  "document-control-and-version": {
    title: "Control del documento e historial de versiones",
    content:
      "BRD de Alta Digital PyME: Expediente Único, versión 0.1. Responsable de negocio: Francisco Mendoza. Responsable de producto: Laura Ortega. Revisora designada: Mariana Lopez, especialista del dominio.",
  },
  "executive-summary": {
    title: "Resumen ejecutivo",
    content:
      "Alta Digital PyME ofrecerá a personas físicas con actividad empresarial y representantes legales un expediente de alta trazable entre la aplicación móvil y Web PyME, reduciendo las cargas duplicadas y preservando las decisiones humanas de control.",
  },
  "business-problem-and-rationale": {
    title: "Problema de negocio y justificación",
    content:
      "Los solicitantes repiten la carga de documentos al cambiar de canal, mientras los equipos de operaciones carecen de una visión consistente del estado del expediente y de la responsabilidad sobre las excepciones.",
  },
  "objectives-and-success-measures": {
    title: "Objetivos de negocio y medidas de éxito",
    content:
      "Reducir las cargas duplicadas elegibles del 42 por ciento al 15 por ciento o menos, completar al menos el 70 por ciento de las reanudaciones elegibles sin volver a cargar un documento verificado y mantener el tiempo mediano de reanudación por debajo de tres minutos.",
  },
  scope: {
    title: "Capacidades de negocio incluidas",
    content:
      "El piloto incluye el alta móvil para personas físicas con actividad empresarial, el alta en Web PyME para representantes legales, la reanudación entre canales, el estado y la reutilización de documentos y la derivación de excepciones a personas autorizadas mediante Identity Hub MX y la API de expedientes.",
  },
  "out-of-scope": {
    title: "Elementos fuera de alcance",
    content:
      "Las decisiones de crédito, el diseño de políticas KYC, la selección de proveedores, el inicio de solicitudes en sucursal, los documentos de arquitectura posteriores, el código, las épicas y las historias de usuario quedan fuera del BRD del piloto.",
  },
  "stakeholders-and-signoff": {
    title: "Interesados, responsables y aprobación",
    content:
      "Francisco Mendoza es responsable de la aceptación de negocio, Laura Ortega del alcance de canales, Mariana Lopez de la revisión según la guía de calidad del dominio y Diego Salas del contexto de integración.",
  },
  "business-actors": {
    title: "Actores de negocio y segmentos de clientes",
    content:
      "Los actores principales son las personas físicas con actividad empresarial que utilizan la aplicación móvil, los representantes legales que utilizan Web PyME, los analistas de operaciones autorizados, los responsables de producto y los revisores de control.",
  },
  "current-state": {
    title: "Proceso actual y dificultades",
    content:
      "Actualmente, a un solicitante que cambia de canal se le puede pedir de nuevo la misma evidencia, y una verificación documental sin resolver exige coordinación manual sin un estado compartido del expediente.",
  },
  "business-process-journeys": {
    title: "Recorridos del proceso de negocio",
    content:
      "Un solicitante autenticado inicia o reanuda una solicitud, recupera el mismo expediente, carga únicamente la evidencia que falta, consulta el estado documental y se deriva a una persona autorizada cuando una verificación resulta indeterminada.",
  },
  "business-requirements": {
    title: "Requisitos de negocio y funcionales",
    content:
      "El catálogo de requisitos aceptados define la recuperación del expediente, la reutilización de documentos verificados elegibles, el estado y los códigos de motivo visibles, los eventos de auditoría completos y la derivación humana de controles fallidos o indeterminados.",
  },
  "business-rules": {
    title: "Reglas de negocio",
    content:
      "La evidencia verificada solo puede reutilizarse cuando se cumplen las condiciones de elegibilidad configuradas. Un control fallido o indeterminado nunca debe convertirse en aprobado sin una decisión humana autorizada.",
  },
  "service-requirements": {
    title: "Requisitos de servicio de negocio y no funcionales",
    content:
      "El piloto requiere un tiempo mediano de reanudación de tres minutos, derivación a operaciones en cinco minutos para los casos de revisión, soporte entre semana de 08:00 a 20:00 en horario de Ciudad de México y visibilidad del estado de la auditoría y las colas.",
  },
  "data-requirements": {
    title: "Requisitos de datos",
    content:
      "El expediente registra los identificadores de solicitud, persona, documento, decisión, canal, suma de comprobación, estado, actor, fecha y hora, código de motivo y correlación sin escribir identificadores fiscales sin enmascarar ni contenido documental en los registros operativos.",
  },
  "systems-and-integrations": {
    title: "Contexto de sistemas e integraciones",
    content:
      "Identity Hub MX proporciona la clave canónica de persona mediante un entorno de pruebas de solo lectura. La API de expedientes es responsable del estado de la solicitud entre canales mediante una interfaz aislada de lectura y escritura para pruebas.",
  },
  "security-privacy-regulatory-controls": {
    title: "Requisitos de seguridad, privacidad, regulación y control",
    content:
      "El acceso documental utiliza roles de mínimo privilegio, los archivos binarios permanecen inaccesibles hasta superar el análisis antimalware, el contenido sensible queda fuera de los registros operativos y las excepciones de control requieren revisión de una persona designada.",
  },
  "dependencies-and-constraints": {
    title: "Dependencias y restricciones",
    content:
      "El piloto depende del acceso de pruebas a Identity Hub MX, el entorno aislado de la API de expedientes, las reglas aprobadas de estado documental, los roles de operaciones designados y la confirmación del responsable sobre el plazo de reutilización documental.",
  },
  "risks-and-mitigations": {
    title: "Riesgos y mitigaciones",
    content:
      "Los riesgos principales son la creación de expedientes duplicados, el acceso documental no autorizado, la reutilización incorrecta, la indisponibilidad del análisis antimalware y las excepciones sin responsable. Las claves de correlación, las pruebas de roles, los reintentos acotados y las colas humanas los mitigan.",
  },
  "business-acceptance-criteria": {
    title: "Criterios de aceptación de negocio",
    content:
      "Los seis escenarios del piloto deben superarse conservando la evidencia, cada requisito aceptado debe ser trazable a una fuente, no debe quedar ningún hallazgo crítico abierto y Mariana Lopez debe confirmar el umbral de la guía de calidad antes de la aprobación.",
  },
  "assumptions-open-questions-decisions": {
    title: "Supuestos, preguntas abiertas y registro de decisiones",
    content:
      "La transferencia asistida en sucursal permanece fuera del primer piloto, pendiente de confirmación del responsable. El evento que inicia el plazo de reutilización y el responsable de los metadatos de auditoría conservados siguen siendo decisiones visibles.",
  },
  glossary: {
    title: "Glosario",
    content:
      "Expediente: registro del alta compartido entre canales. Clave de persona: identificador canónico del cliente de Identity Hub MX. Web PyME: canal web de banca de empresas.",
  },
  "source-traceability-appendix": {
    title: "Anexo de fuentes y trazabilidad",
    content:
      "Las afirmaciones del BRD se vinculan al documento de producto Alta Digital PyME, el memorando de sistemas y controles, el plan operativo del piloto, el BRD de referencia, la guía de calidad del dominio, el glosario y las referencias de control. Las citas conservan literalmente el idioma de la fuente.",
  },
};

type RequirementCopy = Pick<
  Requirement,
  "title" | "requirementStatement" | "rationale" | "proposedJiraGrouping"
> & {
  criterion: {
    statement: string;
    given: string | null;
    when: string | null;
    then: string | null;
  };
};

const requirements: Record<string, RequirementCopy> = {
  "REQ-FUN-001": {
    title: "Crear y reanudar un expediente único",
    requirementStatement:
      "La solución debe crear un dossier_id por solicitud y recuperar el mismo expediente después de que el solicitante se autentique en un canal elegible.",
    rationale:
      "Un expediente estable evita trabajo duplicado cuando el solicitante cambia de canal.",
    proposedJiraGrouping: "Expediente entre canales",
    criterion: {
      statement:
        "Dado un solicitante elegible autenticado con una solicitud existente, cuando reanuda en otro canal admitido, entonces se devuelven el mismo dossier_id y los estados documentales actuales.",
      given: "Un solicitante elegible autenticado con una solicitud existente",
      when: "El solicitante reanuda en otro canal admitido",
      then: "Se devuelven el mismo dossier_id y los estados documentales actuales",
    },
  },
  "REQ-DAT-001": {
    title: "Registrar los metadatos de evidencia del expediente",
    requirementStatement:
      "La solución debe registrar application_id, dossier_id, party_key, tipo de documento, suma de comprobación SHA-256, resultado del análisis, resultado de verificación, canal de captura, fechas y horas, actor y correlation_id para cada cambio de estado documental.",
    rationale:
      "Los metadatos completos permiten la trazabilidad sin copiar el contenido documental a los registros operativos.",
    proposedJiraGrouping: "Evidencia del expediente",
    criterion: {
      statement:
        "Dado un cambio de estado documental, cuando se confirma, entonces los identificadores, resultado, actor, fechas y horas y correlation_id requeridos se almacenan de forma atómica sin contenido documental en los registros operativos.",
      given: "Un cambio de estado documental",
      when: "Se confirma el cambio",
      then: "Los metadatos de evidencia requeridos se almacenan de forma atómica sin contenido documental en los registros operativos",
    },
  },
  "REQ-FUN-002": {
    title: "Reutilizar un documento verificado elegible",
    requirementStatement:
      "Antes de solicitar una carga, la solución debe reutilizar un documento verificado elegible del expediente actual y explicar al solicitante el estado de reutilización.",
    rationale:
      "La reutilización documental reduce la fricción sin omitir verificaciones documentales ni controles.",
    proposedJiraGrouping: "Reutilización documental",
    criterion: {
      statement:
        "Dado un documento verificado elegible del expediente actual, cuando el solicitante llega al requisito correspondiente, entonces se reutiliza el documento y no se solicita una carga duplicada.",
      given: "Un documento verificado elegible del expediente actual",
      when: "El solicitante llega al requisito correspondiente",
      then: "Se reutiliza el documento y no se solicita una carga duplicada",
    },
  },
  "REQ-DAT-002": {
    title: "Resolver el ciclo de vida del expediente",
    requirementStatement:
      "La solución debe eliminar las copias temporales de trabajo y hacer caducar la elegibilidad de reutilización conforme a una decisión de ciclo de vida aprobada por una persona antes del lanzamiento del piloto.",
    rationale:
      "El conjunto de fuentes contiene intencionadamente un conflicto sobre la reutilización y el plazo de eliminación posterior a la decisión.",
    proposedJiraGrouping: "Ciclo de vida del expediente",
    criterion: {
      statement:
        "Dada una decisión de ciclo de vida aprobada, cuando se alcanza el límite de reutilización o eliminación configurado, entonces la copia de trabajo deja de estar disponible y los metadatos de auditoría requeridos siguen siendo trazables.",
      given: "Una decisión de ciclo de vida aprobada",
      when: "Se alcanza el límite de reutilización o eliminación configurado",
      then: "La copia de trabajo deja de estar disponible y los metadatos de auditoría requeridos siguen siendo trazables",
    },
  },
  "REQ-INT-001": {
    title: "Resolver la identidad y el estado documental",
    requirementStatement:
      "La solución debe integrarse con Identity Hub MX, Orquestador Alta PyME, Gestor Documental PyME y Control KYC Sandbox mediante contratos autenticados e identificadores estables.",
    rationale:
      "Los límites claros entre servicios evitan que el expediente asuma la autenticación, los archivos binarios o las decisiones finales.",
    proposedJiraGrouping: "Integración de plataforma",
    criterion: {
      statement:
        "Dada una solicitud autenticada correctamente, cuando se crea o recupera un expediente, entonces se vincula la party_key canónica sin registrar tokens de autenticación ni identificadores fiscales sin enmascarar.",
      given: "Una solicitud autenticada correctamente",
      when: "Se crea o recupera un expediente",
      then: "Se vincula la party_key canónica sin registrar tokens de autenticación ni identificadores fiscales sin enmascarar",
    },
  },
  "REQ-OBS-001": {
    title: "Generar telemetría operativa segura",
    requirementStatement:
      "La solución debe emitir telemetría correlacionada de salud, latencia, análisis, verificación, colas y fallos sin contenido documental, identificadores fiscales sin enmascarar, tokens ni enlaces firmados de almacenamiento.",
    rationale:
      "Operaciones necesita señales de servicio medibles sin crear otra vía de exposición de datos sensibles.",
    proposedJiraGrouping: "Controles de plataforma",
    criterion: {
      statement:
        "Dada una solicitud a la API de expedientes, cuando finaliza, entonces se emite un evento correlacionado de resultado y latencia únicamente con campos de la lista permitida.",
      given: "Una solicitud a la API de expedientes",
      when: "La solicitud finaliza",
      then: "Se emite un evento correlacionado de resultado y latencia únicamente con campos permitidos",
    },
  },
  "REQ-SEC-001": {
    title: "Analizar los documentos y restringir su acceso",
    requirementStatement:
      "La solución debe bloquear documentos sin analizar o con una suma de comprobación no coincidente, aplicar acceso de mínimo privilegio al contenido y auditar cada lectura administrativa y denegación.",
    rationale:
      "Los archivos cargados son datos no confiables y el acceso al contenido documental debe ser atribuible.",
    proposedJiraGrouping: "Controles de plataforma",
    criterion: {
      statement:
        "Dado un archivo sin analizar, una suma de comprobación no coincidente o un rol no autorizado, cuando se solicita contenido documental, entonces se deniega el acceso y se registra un evento de control seguro y atribuible.",
      given:
        "Un archivo sin analizar, una suma de comprobación no coincidente o un rol no autorizado",
      when: "Se solicita contenido documental",
      then: "Se deniega el acceso y se registra un evento de control seguro y atribuible",
    },
  },
  "REQ-FUN-003": {
    title: "Admitir los canales confirmados del piloto",
    requirementStatement:
      "La solución debe admitir el flujo de la aplicación móvil para personas físicas con actividad empresarial y Web PyME para representantes legales; la transferencia asistida en sucursal sigue sujeta a confirmación humana.",
    rationale:
      "El plan operativo supone la exclusión de sucursales mientras el documento de producto describe la transferencia en sucursal como deseable.",
    proposedJiraGrouping: "Expediente entre canales",
    criterion: {
      statement: "El expediente está disponible.",
      given: null,
      when: null,
      then: null,
    },
  },
  "REQ-FUN-004": {
    title: "Notificar al solicitante antes del vencimiento documental",
    requirementStatement:
      "La solución debe proponer un recordatorio antes del vencimiento de un documento reutilizable, sujeto a confirmación del responsable de producto.",
    rationale:
      "Un recordatorio puede reducir el abandono, pero ninguna fuente lo exige.",
    proposedJiraGrouping: "Reutilización documental",
    criterion: {
      statement:
        "Dada una política de recordatorios confirmada, cuando se aproxima el vencimiento de un documento reutilizable, entonces se envía una sola vez el recordatorio configurado por un canal aprobado.",
      given: "Una política de recordatorios confirmada",
      when: "Se aproxima el vencimiento de un documento reutilizable",
      then: "Se envía una sola vez el recordatorio configurado por un canal aprobado",
    },
  },
};

const roles: Record<string, string> = {
  "Product Owner": "Responsable de producto",
  "Data Owner": "Responsable de datos",
  "Solution Architect": "Arquitecto de soluciones",
  "Engineering Lead": "Responsable de ingeniería",
  "Security Owner": "Responsable de seguridad",
  "Identity Platform Owner": "Responsable de la plataforma de identidad",
};

const riskCopy: Record<
  string,
  { title: string; description: string; mitigation: string }
> = {
  "risk-retention": {
    title: "Plazos de conservación contradictorios",
    description: "Dos fuentes incluidas establecen cinco y siete años.",
    mitigation:
      "Los responsables de datos y controles deben aprobar un único plazo respaldado por una política antes del lanzamiento.",
  },
  "risk-evidence": {
    title: "Evidencia de consentimiento incompleta",
    description:
      "La ausencia de campos de evidencia podría impedir una reconstrucción fiable.",
    mitigation:
      "Validar de forma atómica la evidencia requerida al escribirla.",
  },
  "risk-access": {
    title: "Acceso no autorizado al consentimiento",
    description:
      "Un acceso excesivo podría exponer el historial sensible de consentimiento.",
    mitigation:
      "Aplicar mínimo privilegio y registros atribuibles del acceso administrativo.",
  },
  "risk-logging": {
    title: "Datos sensibles en los registros operativos",
    description:
      "Los registros de diagnóstico podrían copiar contenido de consentimiento o identificadores.",
    mitigation:
      "Definir una lista de campos seguros permitidos y probar el enmascaramiento.",
  },
};

const questions: Record<string, string> = {
  "oq-retention":
    "¿El plazo de conservación aprobado es de cinco o siete años y qué política lo rige?",
  "oq-channel": "¿Se incluyen los canales asistidos en la primera versión?",
  "oq-performance":
    "¿Qué objetivos medibles de tiempo de respuesta y capacidad de procesamiento se aplican?",
  "oq-notification":
    "¿La retirada del consentimiento debe generar una notificación al cliente?",
};

function authored<T>(record: Record<string, T>, id: string): T {
  const value = record[id];
  if (!value)
    throw new Error(
      `Spanish demo fixture is missing authored content for ${id}.`,
    );
  return value;
}

/** New Spanish BRD fixture only. Existing drafts and historical snapshots are never inputs. */
export function createSpanishDemoBrd(): PRDDocument {
  const prd = createDemoProject().prd;
  if (!prd || prd.templateId !== "brd-standard-v1")
    throw new Error(
      "The Spanish deterministic demo requires the active BRD template.",
    );
  prd.language = "Spanish";
  prd.title = "Alta Digital PyME: Expediente Único BRD";
  for (const section of prd.sections)
    Object.assign(section, authored(sections, section.sectionId));
  for (const requirement of prd.requirements) {
    const { criterion, ...copy } = authored(
      requirements,
      requirement.requirementId,
    );
    Object.assign(requirement, copy);
    if (requirement.acceptanceCriteria.length !== 1)
      throw new Error(
        `Spanish demo fixture expects one criterion for ${requirement.requirementId}.`,
      );
    Object.assign(requirement.acceptanceCriteria[0]!, criterion);
    requirement.owner = requirement.owner
      ? (roles[requirement.owner] ?? requirement.owner)
      : null;
  }
  Object.assign(prd.objectives[0]!, {
    statement:
      "Reducir las cargas documentales duplicadas preservando las decisiones humanas de control trazables.",
    successMeasure:
      "Reducir las cargas duplicadas elegibles del 42 por ciento al 15 por ciento o menos durante el piloto.",
  });
  Object.assign(prd.stakeholders[0]!, {
    role: "Responsable de producto",
    responsibilities: [
      "Confirmar el alcance de canales",
      "Aprobar los requisitos de negocio",
    ],
    decisionAuthority: "Alcance y resultados de negocio",
  });
  Object.assign(prd.stakeholders[1]!, {
    role: "Arquitecto",
    responsibilities: ["Revisar el contexto de integración y tecnología"],
    decisionAuthority: "Recomendaciones de arquitectura",
  });
  Object.assign(prd.userJourneys[0]!, {
    name: "Registrar el consentimiento durante el alta",
    actor: "Cliente potencial",
    trigger:
      "El cliente llega al paso de consentimiento durante el alta digital.",
    steps: [
      "Leer el texto de consentimiento versionado",
      "Elegir aceptar o rechazar",
      "Enviar la elección",
      "Ver la confirmación",
    ],
    outcome: "Se registran el estado actual y la evidencia auditable.",
  });
  Object.assign(prd.dependencies[0]!, {
    title: "Servicio corporativo de identidad",
    description:
      "Disponibilidad de un identificador de cliente estable y una integración de servicio autenticada.",
    owner: "Responsable de la plataforma de identidad",
  });
  for (const risk of prd.risks) {
    Object.assign(risk, authored(riskCopy, risk.riskId));
    risk.owner = risk.owner ? (roles[risk.owner] ?? risk.owner) : null;
  }
  for (const question of prd.openQuestions) {
    question.question = authored(questions, question.openQuestionId);
    question.owner = question.owner
      ? (roles[question.owner] ?? question.owner)
      : null;
  }
  Object.assign(prd.decisions[0]!, {
    title: "Historial de eventos de solo anexado",
    decision:
      "Utilizar un modelo de solo anexado para los cambios de estado del consentimiento, sujeto a aprobación de arquitectura.",
    rationale:
      "Preserva la evidencia previa y permite obtener un estado actual derivado.",
  });
  return PRDDocumentSchema.parse(prd);
}

export const SPANISH_DEMO_CHANNEL_REVISION = {
  statement:
    "Dado un solicitante elegible autenticado con un expediente existente, cuando reanuda desde la aplicación móvil o Web PyME, entonces se devuelven el mismo dossier_id y los estados documentales actuales sin volver a solicitar un documento verificado elegible.",
  given: "Un solicitante elegible autenticado con un expediente existente",
  when: "El solicitante reanuda desde la aplicación móvil o Web PyME",
  then: "Se devuelven el mismo dossier_id y los estados documentales sin una carga elegible duplicada",
  reason:
    "Hacer que el criterio de aceptación sea observable y verificable sin ampliar el alcance de canales.",
} as const;
